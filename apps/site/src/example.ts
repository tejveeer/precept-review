import { FIVE_PRECEPTS, type Status } from "@precept-review/core";

/** One precept's made-up week, Monday to Sunday. Sunday is the day being reviewed. */
export interface Line {
  title: string;
  days: (Status | null)[];
  /** Observations by day, 0 for Monday. */
  observations: Partial<Record<number, string>>;
}

export const SUNDAY = 6;
export const STATUS_LOOK: Record<Status, { name: string; letter: string }> = {
  stable: { name: "Stable", letter: "S" },
  fragile: { name: "Fragile", letter: "F" },
  breached: { name: "Breached", letter: "B" },
};
export const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** The precept this person adds to the five. Its Sunday is left to the visitor. */
export const OWN = { title: "No entertainment", boundary: "Excludes TV shows. Allows novels." };

const S = "stable";
const F = "fragile";
const B = "breached";
const weeks: Omit<Line, "title">[] = [
  { days: [S, S, S, null, S, S, S], observations: {} },
  { days: [S, S, S, null, S, S, S], observations: {} },
  { days: [S, S, S, null, S, S, S], observations: {} },
  {
    days: [S, B, S, null, S, S, F],
    observations: {
      1: "Said I was sick when I just didn’t want to go.",
      [SUNDAY]: "Told them I was nearly there.",
    },
  },
  {
    days: [S, S, S, null, F, S, S],
    observations: { 4: "One glass at dinner. I didn’t plan to." },
  },
  {
    days: [F, S, S, null, S, S, null],
    observations: {
      0: "Nearly put a show on after dinner.",
      1: "Read a novel instead, and slept early.",
    },
  },
];
/** A made-up month, from its first day. A dash is a day without a review. */
export const MONTH = "SSFSS-SSSBSSSSFSSSS-SSFSSSSBSSS";

const titles = [...FIVE_PRECEPTS.map(({ title }) => title), OWN.title];

export const WEEK: Line[] = weeks.map((week, i) => ({ title: titles[i] ?? "", ...week }));
/** Which of them the visitor reviews. */
export const VISITOR = WEEK.length - 1;
