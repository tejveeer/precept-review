import { findAll } from "./tools";

/**
 * Counts what happens on this page, without saying who: no cookie, nothing kept on the device, and
 * nothing that ties two visits together. apps/app/worker passes the names on to the database, which
 * knows the same ones and keeps only totals. Each is counted once a visit.
 */

/** The parts of the page, in order. */
const PARTS = ["choose", "record", "week", "month", "questions", "end"];

const counted = new Set<string>();
let waiting: string[] = [];
let reached = 0;
// People the app sent here, or who are on their way to it, aren't visiting this page.
const counts = !document.documentElement.classList.contains("from-app");

function count(event: string) {
  if (counted.has(event)) return;
  counted.add(event);
  waiting.push(event);
}

/** Having come as far as this many parts, which includes those scrolled past in a hurry. */
export function reach(parts: number) {
  for (; reached < parts; reached++) count(PARTS[reached] ?? "end");
}

/** Everything goes at once, when the page is left or put away. */
function send() {
  // A page opened in the background and never looked at isn't a visit.
  if (!counts || !counted.has("visit") || waiting.length === 0) return;
  navigator.sendBeacon("/api/count-landing", JSON.stringify(waiting));
  waiting = [];
}

const look = () => {
  if (document.visibilityState === "visible") count("visit");
  else send();
};

export function startCounting() {
  look();
  document.addEventListener("visibilitychange", look);
  addEventListener("pagehide", send);
  for (const link of findAll("[data-count]"))
    link.addEventListener("click", () => {
      const event = link.dataset["count"] ?? "";
      count(event);
      if (event.startsWith("start") || event === "sign_in") count("start");
    });
  for (const sheet of findAll(".sheet"))
    sheet.addEventListener("click", ({ target }) => {
      if (target instanceof Element && target.closest("button, input")) count("demo");
    });
}
