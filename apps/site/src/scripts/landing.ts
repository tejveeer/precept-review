import { reach, startCounting } from "./count";
import { currentScene, measure, moment, play, show, startDemo } from "./demo";
import { startPicture } from "./picture";
import { calm, clamp, find, findAll, part } from "./tools";

const root = document.documentElement;
const how = find(".how");
const plain = find(".plain");
const close = find(".close");
const name = find("h1");
const foot = find(".foot");
const more = find(".more");
const [words, sheet] = [find(".words"), find(".sheet")];
const rising = findAll("[data-rise]");

/* A little weight in the scroll: a wheel moves the goal, and the page follows it. */

/** Seconds the page trails the wheel, and the demo trails the page. More is heavier. */
const WEIGHT = 0.132;
const TRAIL = 0.077;
/** How much of the wheel's distance the page covers. */
const REACH = 0.9;
let goal = scrollY;
let here = scrollY;
let gliding = false;

function glide(to: number) {
  if (!gliding) goal = here = scrollY;
  gliding = true;
  goal = clamp(to, 0, root.scrollHeight - innerHeight);
}

if (!calm && matchMedia("(pointer: fine)").matches)
  addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      const unit = [1, 18, innerHeight][event.deltaMode] ?? 1;
      glide((gliding ? goal : scrollY) + clamp(event.deltaY * unit, -400, 400) * REACH);
    },
    { passive: false },
  );
// The keyboard, the scroll bar and touch move the page themselves.
for (const kind of ["keydown", "pointerdown"] as const)
  addEventListener(kind, () => {
    gliding = false;
  });
more.addEventListener("click", (event) => {
  event.preventDefault();
  const top = how.offsetTop + 24;
  if (calm) scrollTo(0, top);
  else glide(top);
});

/* Things on the page notice the scroll a little. */

function offset(element: HTMLElement) {
  let top = 0;
  for (let at: Element | null = element; at instanceof HTMLElement; at = at.offsetParent)
    top += at.offsetTop;
  return top;
}
const set = (element: HTMLElement, opacity: number, down: number) => {
  element.style.opacity = opacity.toFixed(3);
  element.style.transform = `translateY(${down.toFixed(1)}px)`;
};

let driftedTo = -1;
function drift(y: number) {
  if (y === driftedTo) return;
  driftedTo = y;
  const windows = y / innerHeight;
  // The name lingers, rises slowly and fades.
  set(name, 1 - part(windows, 0.12, 0.62), Math.min(windows, 1.3) * innerHeight * 0.42);
  name.style.letterSpacing = `${-0.055 + part(windows, 0, 0.7) * 0.018}em`;
  set(foot, 1 - part(windows, 0.05, 0.36), Math.min(windows, 1.3) * innerHeight * 0.18);
  more.style.opacity = String(1 - part(windows, 0.03, 0.22));
  // The first scene comes up a touch behind the page, the sheet a little later than the words.
  const behind = (1 - part(windows, 0.45, 1)) ** 2;
  words.style.translate = `0 ${behind * 40}px`;
  sheet.style.translate = `0 ${behind * 110}px`;
  for (const element of rising) {
    const eased = 1 - (1 - part(y + innerHeight - offset(element), 0, innerHeight * 0.36)) ** 2;
    set(element, 0.08 + 0.92 * eased, (1 - eased) * 44);
  }
}

/* One loop drives everything. */

/** Where the photographs belong, in windows from the top of this one. Also counts how far that is. */
function place(y: number) {
  const top = (element: HTMLElement) => (element.offsetTop - y) / innerHeight;
  const start = top(close) - 0.1;
  const still = findAll(".scene").filter(
    (scene) => how.offsetTop + scene.offsetTop - y < innerHeight * 0.4,
  );
  const scene = calm ? still.length - 1 : currentScene();
  if (top(close) < 0.6) reach(6);
  else if (top(plain) < 0.6) reach(5);
  else if (y > innerHeight * 0.6) reach(scene + 1);
  return {
    y,
    end: top(plain) + 0.3,
    start,
    closeTop: close.offsetTop,
    photo: start < 1.15 ? "meadow" : scene < 1 ? "tree" : scene === 1 ? "daisies" : "roses",
    inDemo: start < 1.15 ? 0 : part(y, innerHeight * 0.35, innerHeight * 0.95),
  } as const;
}

startDemo();
startCounting();
const draw = startPicture(measure);
let felt = scrollY;
let before = 0;
function frame(now: number) {
  const step = Math.min(64, now - before || 16) / 1000;
  before = now;
  if (gliding) {
    here += (goal - here) * (1 - Math.exp(-step / WEIGHT));
    if (Math.abs(goal - here) < 0.4) {
      here = goal;
      gliding = false;
    }
    scrollTo(0, here);
  }
  const y = scrollY;
  felt += (y - felt) * (calm ? 1 : 1 - Math.exp(-step / TRAIL));
  if (Math.abs(y - felt) < 0.3) felt = y;
  const from = how.offsetTop - innerHeight * 0.15;
  show(calm ? 1 : moment(part(felt, from, how.offsetTop + how.offsetHeight - innerHeight)));
  if (!calm) drift(felt);
  play(now);
  draw(now, place(y));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
