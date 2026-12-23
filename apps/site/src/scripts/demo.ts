import { STATUSES, type Status } from "@precept-review/core";
import { DAYS, OWN, STATUS_LOOK, SUNDAY, VISITOR, WEEK } from "../example";
import { calm, find, findAll, part } from "./tools";
import { stir } from "./picture";

/**
 * The working copy of the app that stays in place while the page scrolls. `show` puts it as it stands
 * at one point of the scroll, forwards or backwards; `play` lets the week go on by itself.
 */

/** Where each scene starts, on the demo's own scale. The week begins to play at PLAYS. */
const REVIEW = 0.27;
const LOOK_BACK = 0.64;
const PLAYS = 0.9;
/** The page waits a while at the visitor's turn. */
const TURN = 0.6;
const PAUSE = 0.22;
const LENGTH = 1.39;

/** The demo's scale from how far the page has scrolled through it, 0 to 1. */
export const moment = (scrolled: number) => {
  const p = scrolled * LENGTH;
  return p < TURN ? p : Math.max(TURN, p - PAUSE);
};

const scenes = findAll(".scene");
const sceneOf = (name: string) => find(`[data-scene=${name}]`);
const day = find("#day");
const items = findAll(".item", day);
const week = find(".week");
const key = find(".key");
const squares = findAll(".sq", week);
const names = findAll(".n", week);
const weekdays = findAll(".weekday", week);
const seen = find(".seen");
const hint = find(".hint");
const input = find("#own-observation") as HTMLInputElement;

/** Statuses the scroll has reached, and those the visitor pressed, which win. */
const reached: (Status | null)[] = WEEK.map(() => null);
const pressed = new Map<number, Status | null>();

function statusOf(row: number, on: number): Status | null {
  if (on !== SUNDAY) return WEEK[row]?.days[on] ?? null;
  return (pressed.has(row) ? pressed.get(row) : reached[row]) ?? null;
}
function observationOf(row: number, on: number): string {
  if (!statusOf(row, on)) return "";
  if (row === VISITOR && on === SUNDAY) return input.value.trim();
  // The script's observation goes with the script's status.
  if (on === SUNDAY && statusOf(row, on) !== WEEK[row]?.days[on]) return "";
  return WEEK[row]?.observations[on] ?? "";
}

/* The day */

const lit = (button: HTMLElement, on: boolean) => {
  button.setAttribute("aria-pressed", String(on));
};

function drawDay() {
  for (const button of findAll("button", day))
    lit(button, statusOf(Number(button.dataset["row"]), SUNDAY) === button.dataset["status"]);
  items[VISITOR]?.classList.toggle("told", statusOf(VISITOR, SUNDAY) !== null);
  invite();
}

/** Shows one of the lines a heading or a sentence takes turns with. */
function takeTurn(lines: HTMLElement, turn: number) {
  [...lines.children].forEach((line, i) => {
    line.classList.toggle("on", i === turn);
    line.setAttribute("aria-hidden", String(i !== turn));
  });
}

let asked = false;
let written = false;
/** First the visitor is asked for a status, then for an observation. */
function invite() {
  const turn = !asked || written ? 0 : statusOf(VISITOR, SUNDAY) ? 2 : 1;
  day.classList.toggle("yours", turn > 0);
  day.classList.toggle("write", turn === 2);
  if (!calm) for (const lines of findAll(".turns", sceneOf("review"))) takeTurn(lines, turn);
}

/* The week */

type Square = readonly [row: number, day: number];
let picked: Square | null = null;
let status: Status | null = null;
/** How many days have filled in, from Monday. */
let filled = -1;

function drawWeek() {
  const counts = { stable: 0, fragile: 0, breached: 0 };
  for (const square of squares) {
    const row = Number(square.dataset["row"]);
    const on = Number(square.dataset["day"]);
    const now = statusOf(row, on);
    const observed = observationOf(row, on) !== "";
    if (now) counts[now]++;
    for (const each of STATUSES) square.classList.toggle(each, now === each);
    square.classList.toggle("dot", observed);
    square.style.setProperty("--late", `${row * 0.03}s`);
    find("i", square).textContent = now ? STATUS_LOOK[now].letter : "–";
    square.setAttribute(
      "aria-label",
      `${WEEK[row]?.title ?? ""}, ${DAYS[on] ?? ""}: ${now ? STATUS_LOOK[now].name : "not assessed"}${observed ? ", has an observation" : ""}`,
    );
  }
  for (const button of findAll("button", key)) {
    const each = button.dataset["status"] as Status;
    button.textContent = `${STATUS_LOOK[each].name} ${counts[each]}`;
  }
  drawChoice();
}

function drawChoice() {
  const chosen = (row: number, on: number) =>
    status ? statusOf(row, on) === status : picked?.[0] === row && picked[1] === on;
  week.classList.toggle("picked", picked !== null);
  week.classList.toggle("lit", status !== null);
  key.classList.toggle("one", status !== null);
  for (const button of findAll("button", key)) lit(button, button.dataset["status"] === status);
  for (const square of squares) {
    const on = chosen(Number(square.dataset["row"]), Number(square.dataset["day"]));
    lit(square, !status && on);
    square.classList.toggle("match", on);
  }
  weekdays.forEach((name, on) => {
    name.classList.toggle(
      "hot",
      WEEK.some((_, row) => chosen(row, on)),
    );
  });
  names.forEach((name, row) => {
    name.classList.toggle(
      "hot",
      DAYS.some((_, on) => chosen(row, on)),
    );
  });

  const observation = picked ? observationOf(...picked) : "";
  seen.classList.toggle("q", !observation);
  if (observation) seen.textContent = observation;
  else if (picked) seen.textContent = statusOf(...picked) ? "No observation" : "Not assessed";
  else seen.textContent = status ? "" : "A dot marks an observation.";
  if (!calm)
    for (const l of findAll(".turns", sceneOf("week"))) takeTurn(l, status ? 2 : picked ? 1 : 0);
}

/**
 * What the week shows of itself: reading a day, then picking out a status. Never Stable, which would
 * fill the whole grid.
 */
const TURNS: { picked: Square | null; status: Status | null }[] = [
  { picked: [3, 1], status: null },
  { picked: null, status: "fragile" },
  { picked: null, status: "breached" },
  { picked: [4, 4], status: null },
];
const EACH = 2600;
const AFTER_A_PRESS = 9000;
let playing = false;
let turn = -1;
let nextTurn = 0;

export function play(now: number) {
  if (!playing || calm || now < nextTurn) return;
  turn = (turn + 1) % TURNS.length;
  ({ picked, status } = TURNS[turn] ?? { picked: null, status: null });
  // What the visitor wrote comes first.
  if (turn === 0 && observationOf(VISITOR, SUNDAY)) picked = [VISITOR, SUNDAY];
  nextTurn = now + EACH;
  // Screen readers hear only what their user asked for.
  seen.setAttribute("aria-live", "off");
  drawChoice();
}

function byHand() {
  nextTurn = performance.now() + AFTER_A_PRESS;
  seen.setAttribute("aria-live", "polite");
}

/* What each moment of the scroll shows */

/** Types text along with the scroll, with the ink line under it drawing as it goes. */
function type(line: HTMLElement, text: string, amount: number, empty = "") {
  const typed = amount > 0 ? text.slice(0, Math.round(text.length * amount)) : empty;
  if (line.textContent !== typed) line.textContent = typed;
  line.classList.toggle("caret", amount > 0 && amount < 1);
}
const ink = (rule: Element | null, amount: number) => {
  if (rule instanceof HTMLElement) rule.style.setProperty("--w", String(amount < 1 ? amount : 0));
};

const typedTitle = find("[data-typed=title]");
const typedBoundary = find("[data-typed=boundary]");
function typeOwn(line: HTMLElement, text: string, amount: number) {
  type(line, text, amount);
  const ghost = line.previousElementSibling;
  if (ghost instanceof HTMLElement) ghost.style.opacity = line.textContent ? "0" : "1";
  ink(line.parentElement?.nextElementSibling ?? null, amount);
}

let scene = -1;
let folded: boolean | null = null;

/** Which photograph belongs behind the demo: 0 to 2. */
export const currentScene = () => scene;

export function show(p: number) {
  const now = p < REVIEW ? 0 : p < LOOK_BACK ? 1 : 2;
  if (!calm && now !== scene) {
    scene = now;
    scenes.forEach((each, i) => {
      each.classList.toggle("on", i === now);
      each.classList.toggle("next", i > now);
      each.inert = i !== now;
    });
    stir(0.35);
  }

  typeOwn(typedTitle, OWN.title, part(p, 0.05, 0.13));
  typeOwn(typedBoundary, OWN.boundary, part(p, 0.14, 0.23));

  // One precept after another, each at its own point. The visitor's stays empty.
  const before = reached.join();
  WEEK.forEach(({ days }, row) => {
    const from = 0.31 + row * 0.042 + (row > 3 ? 0.05 : 0);
    reached[row] = p >= from ? (days[SUNDAY] ?? null) : null;
  });
  if (reached.join() !== before) {
    drawDay();
    drawWeek();
  }
  WEEK.forEach(({ observations }, row) => {
    const text = observations[SUNDAY];
    const item = items[row];
    if (!text || !item) return;
    const amount = part(p, 0.445, 0.5);
    const note = find(".note", item);
    type(note, text, amount, "Write an observation");
    note.classList.toggle("has", amount > 0);
    ink(find(".rule", item), amount);
  });
  const room = day.parentElement?.clientHeight ?? 0;
  if (!calm)
    day.style.transform = `translateY(${-Math.max(0, day.offsetHeight - room) * part(p, 0.35, 0.56)}px)`;
  const ask = p >= 0.555 && p < LOOK_BACK;
  if (ask !== asked) {
    asked = ask;
    invite();
  }

  // Sunday arrives as full rows of colour and folds into its column. Then the days before it fill in.
  const fold = p >= 0.7;
  if (fold !== folded) {
    folded = fold;
    week.classList.toggle("unfolded", !fold);
  }
  const days = Math.floor(part(p, 0.73, 0.86) * SUNDAY + 0.01);
  if (days !== filled) {
    filled = days;
    for (const square of squares) {
      const on = Number(square.dataset["day"]);
      square.classList.toggle("gone", on !== SUNDAY && on >= days);
    }
  }
  hint.style.opacity = !calm && p >= LENGTH - PAUSE - 0.02 ? "0" : "1";

  const plays = p >= PLAYS;
  if (plays === playing) return;
  playing = plays;
  turn = -1;
  nextTurn = 0;
  if (!plays && (picked || status)) {
    picked = status = null;
    drawChoice();
  }
}

/** How much wider than its square a day's row is before it folds. */
export function measure() {
  const [first] = squares;
  const last = squares[SUNDAY];
  if (!first || !last?.offsetWidth) return;
  const row = last.offsetLeft + last.offsetWidth - first.offsetLeft;
  week.style.setProperty("--wide", String(row / last.offsetWidth));
}

/** The example day is the latest Sunday, so its date and its week are always real. */
function nameDays() {
  const sunday = new Date();
  sunday.setDate(sunday.getDate() - sunday.getDay());
  const monday = new Date(sunday);
  monday.setDate(sunday.getDate() - 6);
  const say = (date: Date, options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString("en-US", options);
  const short = { month: "long", day: "numeric" } as const;
  find("#date").textContent = say(sunday, { weekday: "long", ...short });
  const oneMonth = monday.getMonth() === sunday.getMonth();
  find("#dates").textContent =
    `${say(monday, short)} – ${say(sunday, oneMonth ? { day: "numeric" } : short)}`;
}

export function startDemo() {
  day.addEventListener("click", ({ target }) => {
    const button = target instanceof Element ? target.closest("button") : null;
    if (!button) return;
    const row = Number(button.dataset["row"]);
    const next = button.dataset["status"] as Status;
    pressed.set(row, statusOf(row, SUNDAY) === next ? null : next);
    stir(0.1);
    drawDay();
    drawWeek();
  });
  input.addEventListener("input", () => {
    written = false;
    invite();
    drawWeek();
  });
  input.addEventListener("keydown", ({ key }) => {
    if (key === "Enter") input.blur();
  });
  input.addEventListener("blur", () => {
    written = input.value.trim() !== "";
    invite();
  });
  week.addEventListener("click", ({ target }) => {
    const square = target instanceof Element ? target.closest<HTMLElement>(".sq") : null;
    if (!square) return;
    const row = Number(square.dataset["row"]);
    const on = Number(square.dataset["day"]);
    byHand();
    status = null;
    picked = picked?.[0] === row && picked[1] === on ? null : [row, on];
    drawChoice();
  });
  key.addEventListener("click", ({ target }) => {
    const button = target instanceof Element ? target.closest("button") : null;
    if (!button) return;
    const next = button.dataset["status"] as Status;
    byHand();
    picked = null;
    status = status === next ? null : next;
    drawChoice();
  });

  nameDays();
  if (calm) picked = [3, 1];
  drawDay();
  drawWeek();
  measure();
  addEventListener("resize", measure);
  void document.fonts.ready.then(measure);
}
