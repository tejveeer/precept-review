import { STATUSES, type Status } from "@precept-review/core";
import { DAYS, MONTH, OWN, STATUS_LOOK, SUNDAY, VISITOR, WEEK } from "../example";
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
/** While the week plays, each this much further on makes sure of its next turn. */
const STEP = 0.085;
const WHOLE_MONTH = 1.24;
const LENGTH = 1.63;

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
const key = find(".key", sceneOf("week"));
const squares = findAll(".sq", week);
const names = findAll(".n", week);
const weekdays = findAll(".weekday", week);
const seen = find(".seen");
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
  const next = WEEK.findIndex((_, row) => !statusOf(row, SUNDAY));
  items.forEach((item, row) => item.classList.toggle("next", row === next));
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
  if (!calm) for (const lines of findAll(".turns", sceneOf("record"))) takeTurn(lines, turn);
}

/* The week */

/** A square. Without a day it is a precept's whole week, and without a row a whole day. */
type Picked = readonly [row: number | null, day: number | null];
let picked: Picked | null = null;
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
  drawMonth();
}

const isPicked = (row: number | null, on: number | null) =>
  !status && picked?.[0] === row && picked[1] === on;

function drawChoice() {
  const chosen = (row: number, on: number) =>
    status
      ? statusOf(row, on) === status
      : picked !== null && (picked[0] ?? row) === row && (picked[1] ?? on) === on;
  week.classList.toggle("picked", picked !== null);
  week.classList.toggle("lit", status !== null);
  drawKey(key, status);
  for (const square of squares) {
    const [row, on] = [Number(square.dataset["row"]), Number(square.dataset["day"])];
    lit(square, isPicked(row, on));
    square.classList.toggle("match", chosen(row, on));
  }
  weekdays.forEach((name, on) => {
    lit(name, isPicked(null, on));
    // A whole precept has every day, so none of them stands out.
    const points = status !== null || (picked !== null && picked[1] !== null);
    name.classList.toggle("hot", points && WEEK.some((_, row) => chosen(row, on)));
  });
  names.forEach((name, row) => {
    lit(name, isPicked(row, null));
    name.classList.toggle(
      "hot",
      DAYS.some((_, on) => chosen(row, on)),
    );
  });
  read(picked);
  const line = status ? 4 : !picked ? 0 : picked[0] === null ? 2 : picked[1] === null ? 3 : 1;
  if (!calm) for (const lines of findAll(".turns", sceneOf("week"))) takeTurn(lines, line);
}

function drawKey(which: HTMLElement, on: Status | null) {
  which.classList.toggle("one", on !== null);
  for (const button of findAll("button", which)) lit(button, button.dataset["status"] === on);
}

const make = (tag: string, name: string, text = "") => {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
};

/** Shows what was written about whatever is picked, as the app does under its grid. */
function read(picked: Picked | null) {
  const quiet = (text: string) => {
    seen.classList.add("q");
    seen.textContent = text;
  };
  if (!picked) {
    quiet(status ? "" : "A dot marks an observation.");
    return;
  }
  const [row, on] = picked;
  if (row !== null && on !== null) {
    const observation = observationOf(row, on);
    if (!observation) {
      quiet(statusOf(row, on) ? "No observation" : "Not assessed");
      return;
    }
    seen.classList.remove("q");
    seen.textContent = observation;
    return;
  }
  const lines = WEEK.flatMap(({ title }, r) =>
    DAYS.flatMap((name, d) => {
      const text = (row ?? r) === r && (on ?? d) === d ? observationOf(r, d) : "";
      const now = statusOf(r, d);
      if (!text || !now) return [];
      const line = make("div", "line");
      const mark = make("i", now, STATUS_LOOK[now].letter);
      mark.setAttribute("aria-label", STATUS_LOOK[now].name);
      mark.setAttribute("role", "img");
      line.append(
        mark,
        make("b", "", row === null ? title : name.slice(0, 3)),
        make("p", "", text),
      );
      return [line];
    }),
  );
  seen.classList.remove("q");
  seen.replaceChildren(
    make("b", "", row === null ? DAYS[on ?? 0] : WEEK[row]?.title),
    ...(lines.length ? lines : [make("p", "none", "No observations")]),
  );
}

/**
 * What the week shows of itself: a square, a day, a precept, then picking out a status. Never Stable,
 * which would fill the whole grid.
 */
const TURNS: { picked: Picked | null; status: Status | null }[] = [
  { picked: [4, 4], status: null },
  { picked: [null, 1], status: null },
  { picked: [3, null], status: null },
  { picked: null, status: "fragile" },
  { picked: null, status: "breached" },
];
const EACH = 3000;
const AFTER_A_PRESS = 9000;
let playing = false;
let turn = -1;
/** The turn that the scroll has reached. */
let due = 0;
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

let hands = false;
function byHand() {
  hands = true;
  nextTurn = performance.now() + AFTER_A_PRESS;
  seen.setAttribute("aria-live", "polite");
}

/* The month */

const month = find(".month");
const monthKey = find(".key", sceneOf("month"));
let monthStatus: Status | null = null;

const dates: HTMLElement[] = [];
/** The last date that has come, and whether the example week leads up to it. */
let last = 0;
let withWeek = false;

/** Lays out the last month with enough days behind it to look like one. */
function layOutMonth(sunday: Date) {
  const first = new Date(sunday.getFullYear(), sunday.getMonth(), 1);
  withWeek = sunday.getDate() >= 20;
  if (!withWeek) first.setMonth(first.getMonth() - 1);
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  last = withWeek ? sunday.getDate() : length;
  find("#month-name").textContent = first.toLocaleDateString("en-US", { month: "long" });
  for (let date = 1; date <= length; date++) {
    const cell = make("i", "", String(date));
    if (date === 1) cell.style.gridColumnStart = String(((first.getDay() + 6) % 7) + 1);
    cell.style.setProperty("--late", `${date * 0.014}s`);
    dates.push(cell);
  }
  month.append(...dates);
}

/** By the app's rule. An example day without any review stays grey, and so does one with a gap. */
function dayStatus(on: number): Status | undefined {
  const all = WEEK.map((_, row) => statusOf(row, on));
  if (all.includes("breached")) return "breached";
  if (all.includes("fragile")) return "fragile";
  return all.includes(null) ? undefined : "stable";
}

function drawMonth() {
  const counts = { stable: 0, fragile: 0, breached: 0 };
  dates.forEach((cell, i) => {
    const ago = last - 1 - i;
    const now =
      withWeek && ago >= 0 && ago <= SUNDAY
        ? dayStatus(SUNDAY - ago)
        : STATUSES.find((each) => STATUS_LOOK[each].letter === MONTH[i]);
    cell.className = ago < 0 ? "later" : (now ?? "");
    if (now && ago >= 0) counts[now]++;
  });
  for (const button of findAll("button", monthKey)) {
    const each = button.dataset["status"] as Status;
    button.textContent = `${STATUS_LOOK[each].name} ${counts[each]}`;
  }
  markMonth();
}

function markMonth() {
  drawKey(monthKey, monthStatus);
  month.classList.toggle("lit", monthStatus !== null);
  for (const cell of dates)
    cell.classList.toggle("match", monthStatus !== null && cell.classList.contains(monthStatus));
}

function chooseInMonth(next: Status | null) {
  monthStatus = next;
  // The days arrive one after another, but answer a press together.
  month.classList.add("touched");
  markMonth();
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

/** Which photograph belongs behind the demo: 0 to 3. */
export const currentScene = () => scene;

export function show(p: number) {
  const now = p < REVIEW ? 0 : p < LOOK_BACK ? 1 : p < WHOLE_MONTH ? 2 : 3;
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

  month.classList.toggle("empty", !calm && p < WHOLE_MONTH);
  const plays = p >= PLAYS && p < WHOLE_MONTH;
  // Someone who scrolls on sees the next turn at once, so that none is missed on the way.
  const reaches = plays ? Math.min(TURNS.length - 2, Math.floor((p - PLAYS) / STEP)) : 0;
  if (reaches > due && turn < reaches && !hands) {
    turn = reaches - 1;
    nextTurn = 0;
  }
  due = reaches;
  if (plays === playing) return;
  playing = plays;
  hands = false;
  turn = -1;
  nextTurn = 0;
  if (!plays && (picked || status)) {
    picked = status = null;
    drawChoice();
  }
}

const TALLEST = 50;
const SHORTEST = 26;
/** Kept free under the last line. */
const FOOT = 20;

/** Makes the squares as tall as they can be while everything there is to read still fits below. */
function fit() {
  // Standing still, the page has no fixed height to fit into.
  if (calm) return;
  const all: Picked[] = [
    ...WEEK.map((_, row) => [row, null] as const),
    ...DAYS.map((_, on) => [null, on] as const),
    [VISITOR, SUNDAY],
  ];
  seen.style.flexShrink = "0";
  const longest = Math.max(
    ...all.map((each) => {
      read(each);
      return seen.offsetHeight;
    }),
  );
  seen.style.flexShrink = "";
  read(picked);
  const room = (seen.parentElement?.clientHeight ?? 0) - FOOT;
  const above = seen.offsetTop - week.offsetHeight;
  for (let height = TALLEST; height >= SHORTEST; height -= 1) {
    week.style.setProperty("--sq", `${height}px`);
    if (above + week.offsetHeight + longest <= room) return;
  }
}

/** Also how much wider than its square a day's row is before it folds. */
export function measure() {
  fit();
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
  layOutMonth(sunday);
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
    fit();
  });
  input.addEventListener("keydown", ({ key }) => {
    if (key === "Enter") input.blur();
  });
  input.addEventListener("blur", () => {
    written = input.value.trim() !== "";
    invite();
  });
  week.addEventListener("click", ({ target }) => {
    const button = target instanceof Element ? target.closest("button") : null;
    if (!button) return;
    const { row: inRow, day: onDay } = button.dataset;
    const row = inRow === undefined ? null : Number(inRow);
    const on = onDay === undefined ? null : Number(onDay);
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

  monthKey.addEventListener("click", ({ target }) => {
    const button = target instanceof Element ? target.closest("button") : null;
    if (!button) return;
    const next = button.dataset["status"] as Status;
    chooseInMonth(monthStatus === next ? null : next);
  });

  nameDays();
  if (calm) picked = [3, null];
  drawDay();
  drawWeek();
  measure();
  addEventListener("resize", measure);
  void document.fonts.ready.then(measure);
}
