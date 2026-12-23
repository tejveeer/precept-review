import { useEffect, useRef } from "react";
import { Image } from "react-native";
import { PICTURES, type PictureName } from "./pictures";
import { FRAGMENT, VERTEX } from "./picture-shader";
import { wind } from "./wind";

/** Fast enough to look alive, slow enough to be kind to a battery. */
const FRAME = 1000 / 30;
/** How long a new photograph takes to come through the one before. */
const ARRIVAL = 2600;
const MAX_SCALE = 2;

const address = (name: PictureName) => {
  // The browser build of React Native resolves bundled images, but its types leave this out.
  const asset = PICTURES[name].source as string | { uri: string };
  return typeof asset === "string" ? asset : asset.uri;
};

const images = new Map<PictureName, Promise<HTMLImageElement>>();
function load(name: PictureName): Promise<HTMLImageElement> {
  const known = images.get(name);
  if (known) return known;
  const image = new window.Image();
  image.src = address(name);
  const ready = image.decode().then(() => image);
  images.set(name, ready);
  ready.catch(() => images.delete(name));
  return ready;
}

/**
 * The photograph as grain on paper, moved by wind. Without WebGL it is a still photograph. `full` is
 * for one behind the words, with the landing page's sun, paper and lighter touch.
 */
export function Picture({
  name,
  full = false,
  shade = 0,
}: {
  name: PictureName;
  full?: boolean;
  /** With `full`: 1 darkens the side the words are on. */
  shade?: 0 | 1;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof start>>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const started = start(canvas.current, full);
    scene.current = started;
    return () => {
      scene.current = null;
      started?.stop();
    };
  }, [full]);

  useEffect(() => {
    scene.current?.show(name);
  }, [name, full]);
  useEffect(() => {
    scene.current?.darken(shade);
  }, [shade, full]);

  const [x, y] = PICTURES[name].focus;
  return (
    <div
      aria-hidden
      data-testid={`picture-${name}`}
      style={{ position: "relative", flex: 1, overflow: "hidden", background: "#0b0c0e" }}
    >
      <Image
        source={PICTURES[name].source}
        style={{ position: "absolute", width: "100%", height: "100%" }}
        // Matches the crop the canvas uses, so nothing jumps when it takes over.
        {...{ resizeMode: "cover", objectPosition: `${x * 100}% ${y * 100}%` }}
      />
      {full ? <div style={{ position: "absolute", inset: 0, background: "#0006" }} /> : null}
      <canvas
        ref={canvas}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      />
    </div>
  );
}

function start(canvas: HTMLCanvasElement, full: boolean) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: true });
  if (!gl) return null;
  const program = link(gl, full);
  if (!program) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const at = (uniform: string) => gl.getUniformLocation(program, uniform);
  const place = {
    size: at("size"),
    scale: at("scale"),
    time: at("time"),
    breeze: at("breeze"),
    lift: at("lift"),
    arrival: at("arrival"),
    hand: at("hand"),
    drag: at("drag"),
    press: at("press"),
    // Only with `full`. Setting one that the shader doesn't have does nothing.
    edges: at("edges"),
    shade: at("shade"),
    narrow: at("narrow"),
  };
  // As on the landing page, a picture behind the words barely notices a hand.
  const push = full ? 4 : PUSH;
  const reach = full ? 1.5 : 2.5;
  // Two layers: the photograph arriving, and the one it covers.
  const layers = [0, 1].map((i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.uniform1i(at(`photo${i}`), i);
    return { photo: at(`shape${i}`), root: at(`root${i}`) };
  });
  const fill = (i: number, name: PictureName, image: HTMLImageElement) => {
    const { focus, root, sway } = PICTURES[name];
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    const layer = layers[i];
    if (!layer) return;
    gl.uniform3f(layer.photo, image.naturalWidth / image.naturalHeight, focus[0], focus[1]);
    gl.uniform3f(layer.root, root[0], root[1], sway);
  };

  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let stopped = false;
  let wanted: PictureName | null = null;
  let shown: { name: PictureName; image: HTMLImageElement } | null = null;
  let visible = true;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let arrivedFrom = -ARRIVAL;
  // The picture is heavy: it follows the page late, and settles.
  let lift = wind.scroll;
  let speed = 0;
  let breeze = 0;
  // A pointer brushes the plant, which springs back and sways a little before it rests.
  const hand = { x: 0.5, y: 0.5, seen: false };
  const drag = { x: spring(), y: spring() };
  const press = spring();
  let shade = 0;
  let shadeWanted = 0;

  const arrival = () => ease((clock - arrivedFrom) / ARRIVAL);

  const draw = () => {
    gl.uniform2f(place.size, canvas.width, canvas.height);
    gl.uniform1f(place.scale, canvas.width / Math.max(1, canvas.clientWidth));
    gl.uniform1f(place.time, clock / 1000);
    gl.uniform1f(place.breeze, breeze);
    gl.uniform1f(place.lift, still.matches ? 0 : lift);
    gl.uniform1f(place.arrival, still.matches ? 1 : arrival());
    gl.uniform2f(place.hand, hand.x, hand.y);
    gl.uniform2f(place.drag, drag.x.at, drag.y.at);
    gl.uniform1f(place.press, press.at);
    // It fills the window, so its edges are far outside.
    gl.uniform2f(place.edges, 9, 9);
    gl.uniform1f(place.shade, still.matches ? shadeWanted : shade);
    gl.uniform1f(place.narrow, canvas.clientWidth <= 820 ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const tick = (now: number) => {
    frame = 0;
    if (stopped || !shown || still.matches || !visible || document.hidden) return;
    const passed = now - last;
    if (passed >= FRAME - 2) {
      last = now;
      const step = Math.min(passed, 64) / 1000;
      clock += step * 1000;
      speed += ((wind.scroll - lift) * 26 - speed * 8.5) * step;
      lift += speed * step;
      breeze += (wind.gust + clamp(speed / 1400) - breeze) * Math.min(1, step * 3.2);
      wind.gust *= Math.exp(-step * 1.7);
      for (const s of [drag.x, drag.y, press]) settle(s, step, full ? 11 : 3.6);
      shade += (shadeWanted - shade) * Math.min(1, step * 5);
      draw();
    }
    frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (stopped || !shown) return;
    if (still.matches) draw();
    else if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  const move = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    if (hand.seen) {
      drag.x.speed = clamp(drag.x.speed / push + (x - hand.x) * reach) * push;
      drag.y.speed = clamp(drag.y.speed / push + (y - hand.y) * reach) * push;
    }
    Object.assign(hand, { x, y, seen: true });
  };
  const touch = (event: PointerEvent) => {
    hand.seen = false;
    move(event);
    press.speed = full ? 1.1 : PUSH;
  };
  const leave = () => {
    hand.seen = false;
  };
  // The canvas lies on top of the photograph, so it is what the pointer meets, unless words cover it.
  const felt: HTMLElement = full ? document.body : canvas;
  felt.addEventListener("pointermove", move);
  felt.addEventListener("pointerdown", touch);
  felt.addEventListener("pointerleave", leave);

  const resize = new ResizeObserver(() => {
    const scale = Math.min(window.devicePixelRatio, full ? 1.5 : MAX_SCALE);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (shown) draw();
  });
  resize.observe(canvas);
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    wake();
  });
  sight.observe(canvas);
  document.addEventListener("visibilitychange", wake);
  still.addEventListener("change", wake);

  return {
    show: (name: PictureName) => {
      wanted = name;
      load(name).then(
        (image) => {
          if (stopped || wanted !== name || shown?.name === name) return;
          if (shown) {
            // Moving on again early: what is still mostly showing stays underneath.
            if (arrival() > 0.5) fill(1, shown.name, shown.image);
            arrivedFrom = clock;
          } else {
            fill(1, name, image);
          }
          fill(0, name, image);
          shown = { name, image };
          wake();
        },
        () => {
          // The still photograph underneath has its own way to load.
        },
      );
    },
    darken: (to: 0 | 1) => {
      shadeWanted = to;
      wake();
    },
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      felt.removeEventListener("pointermove", move);
      felt.removeEventListener("pointerdown", touch);
      felt.removeEventListener("pointerleave", leave);
      resize.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", wake);
      still.removeEventListener("change", wake);
      gl.deleteProgram(program);
    },
  };
}

/** The fastest a hand can set the plant moving. */
const PUSH = 9;
interface Spring {
  at: number;
  speed: number;
}
const spring = (): Spring => ({ at: 0, speed: 0 });
const settle = (s: Spring, step: number, damping: number) => {
  s.speed += (-s.at * 38 - s.speed * damping) * step;
  s.at += s.speed * step;
};

const clamp = (n: number) => Math.max(-1, Math.min(1, n));
const ease = (t: number) => {
  const n = Math.max(0, Math.min(1, t));
  return 1 - (1 - n) ** 1.5;
};

function link(gl: WebGLRenderingContext, full: boolean): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, full ? `#define PAGE\n${FRAGMENT}` : FRAGMENT],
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
