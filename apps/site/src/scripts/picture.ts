import daisies from "../../../app/assets/pictures/daisies.jpg?url";
import meadow from "../../../app/assets/pictures/meadow.jpg?url";
import roses from "../../../app/assets/pictures/roses.jpg?url";
import tree from "../../../app/assets/pictures/tree.jpg?url";
import { FRAGMENT, VERTEX } from "../../../app/src/ui/picture-shader";
import { calm, clamp, find } from "./tools";

/**
 * The app's living photograph, filling the window behind the page. The page thins it into grain where
 * a photograph ends, so none of them has an edge.
 */

type Photo = "tree" | "daisies" | "roses" | "meadow";
type Pair = readonly [x: number, y: number];
/** As in the app's pictures.ts, but cropped for the whole window. */
const PHOTOS: Record<Photo, { src: string; focus: Pair; root: Pair; sway: number }> = {
  tree: { src: tree, focus: [0.55, 0.34], root: [0.47, 1], sway: 0.022 },
  daisies: { src: daisies, focus: [0.5, 0.56], root: [0.58, 1.1], sway: 0.03 },
  roses: { src: roses, focus: [0.48, 0.45], root: [0.55, 1], sway: 0.034 },
  meadow: { src: meadow, focus: [0.58, 0.5], root: [0.7, 1.05], sway: 0.03 },
};

export interface Place {
  y: number;
  /** Where the first photograph ends and the last begins, in windows from the top of this one. */
  end: number;
  start: number;
  closeTop: number;
  photo: Photo;
  /** How far into the demo, where words lie on the photograph. */
  inDemo: number;
}

/** Seconds a new photograph takes to come through the one before. */
const ARRIVAL = 2.4;
/** The fastest a hand can move the plant. */
const PUSH = 4;
const MAX_SCALE = 1.5;

let gust = 0;
/** A light stir of wind. The same whatever was chosen. */
export const stir = (strength: number) => {
  gust = strength;
};

/** Starts loading, and returns what draws one frame. Without WebGL the still photographs stay. */
export function startPicture(resized: () => void): (now: number, place: Place) => void {
  const root = document.documentElement;
  const canvas = find("#photo") as HTMLCanvasElement;
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  const program = gl && link(gl);
  if (!gl || !program) {
    root.classList.add("flat");
    return () => undefined;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const places = new Map<string, WebGLUniformLocation | null>();
  const at = (uniform: string) => {
    if (!places.has(uniform)) places.set(uniform, gl.getUniformLocation(program, uniform));
    return places.get(uniform) ?? null;
  };
  for (const layer of [0, 1]) {
    gl.activeTexture(gl.TEXTURE0 + layer);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.uniform1i(at(`photo${layer}`), layer);
  }

  const images = new Map<Photo, HTMLImageElement>();
  const load = (photo: Photo) => {
    const image = new Image();
    image.src = PHOTOS[photo].src;
    return image.decode().then(
      () => images.set(photo, image),
      () => undefined,
    );
  };
  // The first photograph has the connection to itself.
  void load("tree").then(() => Promise.all([load("daisies"), load("roses"), load("meadow")]));

  /** Layer 0 is the photograph arriving, layer 1 the one it covers. */
  const fill = (layer: number, photo: Photo) => {
    const image = images.get(photo);
    if (!image) return;
    const { focus, root, sway } = PHOTOS[photo];
    gl.activeTexture(gl.TEXTURE0 + layer);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.uniform3f(at(`shape${layer}`), image.naturalWidth / image.naturalHeight, ...focus);
    gl.uniform3f(at(`root${layer}`), ...root, sway);
  };

  let shown: Photo | null = null;
  let clock = 0;
  let arrivedAt = -ARRIVAL;
  let last = 0;
  let lastY = -1;
  let blank = false;
  // The picture is heavy: it follows the page late, and settles.
  let lift = 0;
  let speed = 0;
  let breeze = 0;
  let shade = 0;
  const hand = { x: 0.5, y: 0.5, seen: false };
  const [dragX, dragY, press] = [spring(), spring(), spring()];

  const brush = (event: PointerEvent) => {
    const x = event.clientX / innerWidth;
    const y = event.clientY / innerHeight;
    if (hand.seen) {
      dragX.speed = clamp(dragX.speed / PUSH + (x - hand.x) * 1.5, -1, 1) * PUSH;
      dragY.speed = clamp(dragY.speed / PUSH + (y - hand.y) * 1.5, -1, 1) * PUSH;
    }
    Object.assign(hand, { x, y, seen: true });
  };
  addEventListener("pointermove", brush, { passive: true });
  addEventListener(
    "pointerdown",
    (event) => {
      hand.seen = false;
      brush(event);
      press.speed = 1.1;
    },
    { passive: true },
  );

  new ResizeObserver(() => {
    const scale = Math.min(devicePixelRatio, MAX_SCALE);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    blank = false;
    lastY = -1;
    resized();
  }).observe(canvas);

  let paper = paperColour();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    paper = paperColour();
    blank = false;
    lastY = -1;
  });

  const change = (photo: Photo, inSight: boolean) => {
    if (photo === shown || !images.has(photo)) return;
    if (shown && inSight) {
      // Moving on again early: what is still mostly showing stays underneath.
      if ((clock - arrivedAt) / ARRIVAL > 0.5) fill(1, shown);
      arrivedAt = clock;
    } else {
      fill(1, photo);
      arrivedAt = clock - ARRIVAL;
    }
    fill(0, photo);
    shown = photo;
  };

  return (now, { y, end, start, closeTop, photo, inDemo }) => {
    if (document.hidden) return;
    if (end < -0.1 && start > 1.1) {
      // Only the page is in sight, so the photograph rests.
      if (!blank) {
        gl.clearColor(...paper, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        blank = true;
      }
      change(photo, false);
      return;
    }
    // Full speed while scrolling. Otherwise half is enough, and kinder to a battery.
    if (now - last < (y === lastY ? 31 : 15)) return;
    const step = Math.min(64, now - last) / 1000;
    last = now;
    lastY = y;
    blank = false;
    change(photo, end > -0.1);
    if (!shown) return;

    if (!calm) clock += step;
    speed += ((y - lift) * 26 - speed * 8.5) * step;
    lift += speed * step;
    breeze += (gust + clamp(speed / 1800, -1, 1) - breeze) * Math.min(1, step * 3.2);
    gust *= Math.exp(-step * 1.7);
    for (const each of [dragX, dragY, press]) settle(each, step);
    shade = calm ? inDemo : shade + (inDemo - shade) * Math.min(1, step * 6);

    const moving = calm ? 0 : 1;
    const arrived = calm ? 1 : 1 - (1 - clamp((clock - arrivedAt) / ARRIVAL)) ** 1.5;
    gl.uniform2f(at("size"), canvas.width, canvas.height);
    gl.uniform1f(at("scale"), canvas.width / Math.max(1, canvas.clientWidth));
    gl.uniform1f(at("time"), clock);
    gl.uniform1f(at("breeze"), breeze * moving);
    gl.uniform1f(at("lift"), (lift - (start < 1.15 ? closeTop : 0)) * moving);
    gl.uniform1f(at("arrival"), arrived);
    gl.uniform2f(at("hand"), hand.x, hand.y);
    gl.uniform2f(at("drag"), dragX.at * moving, dragY.at * moving);
    gl.uniform1f(at("press"), press.at * moving);
    gl.uniform2f(at("edges"), end, start);
    gl.uniform3f(at("paper"), ...paper);
    gl.uniform1f(at("shade"), shade);
    gl.uniform1f(at("narrow"), innerWidth <= 820 ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    root.classList.add("live");
  };
}

interface Spring {
  at: number;
  speed: number;
}
const spring = (): Spring => ({ at: 0, speed: 0 });
/** Damped enough to settle without swaying back. */
const settle = (s: Spring, step: number) => {
  s.speed += (-s.at * 38 - s.speed * 11) * step;
  s.at += s.speed * step;
};

function paperColour(): [number, number, number] {
  const [r = 255, g = 255, b = 255] = (
    getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) ?? []
  ).map(Number);
  return [r / 255, g / 255, b / 255];
}

function link(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, `#define PAGE\n${FRAGMENT}`],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  console.warn("The picture stays still:", gl.getProgramInfoLog(program));
  return null;
}
