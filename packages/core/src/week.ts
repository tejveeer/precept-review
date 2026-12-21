import { addDays, isFutureDay, weekDates, type PlainDate } from "./dates";
import type { Assessment, PreceptVersion, Status } from "./model";
import { appliesOn, inOrder, isCancelled } from "./precepts";

export type CellState = Status | "not_assessed" | "not_yet_due" | "not_in_effect";

export interface WeekCell {
  date: PlainDate;
  state: CellState;
  observation: string | null;
  /** Whether "Open this day" is offered. */
  canOpen: boolean;
}

export interface WeekRow {
  version: PreceptVersion;
  cells: WeekCell[];
  stable: number;
  assessed: number;
  /** Set when the version starts after this week's Monday. */
  startsOn: PlainDate | null;
  /** The last day it applied, set when that is before this week's Sunday. */
  lastDay: PlainDate | null;
}

export interface Week {
  dates: PlainDate[];
  rows: WeekRow[];
  counts: Record<Status, number>;
}

/** Builds the Monday-to-Sunday grid for the week that contains `date`. */
export function buildWeek(
  versions: readonly PreceptVersion[],
  assessments: readonly Assessment[],
  date: PlainDate,
  today: PlainDate,
): Week {
  const dates = weekDates(date);
  const monday = dates[0] ?? date;
  const sunday = addDays(monday, 6);
  const counts: Record<Status, number> = { stable: 0, fragile: 0, breached: 0 };
  const key = (versionId: string, day: PlainDate) => `${day} ${versionId}`;
  const inWeek = new Map(
    assessments
      .filter((a) => a.date >= monday && a.date <= sunday)
      .map((a) => [key(a.versionId, a.date), a]),
  );

  const rows = inOrder(versions)
    .filter(
      (v) => !isCancelled(v) && dates.some((d) => appliesOn(v, d) || inWeek.has(key(v.id, d))),
    )
    .map((version): WeekRow => {
      let stable = 0;
      let assessed = 0;
      const cells = dates.map((day): WeekCell => {
        const record = inWeek.get(key(version.id, day));
        const future = isFutureDay(day, today);
        if (record) {
          counts[record.status]++;
          assessed++;
          if (record.status === "stable") stable++;
          return {
            date: day,
            state: record.status,
            observation: record.observation,
            canOpen: !future,
          };
        }
        const applies = appliesOn(version, day);
        const state = !applies ? "not_in_effect" : future ? "not_yet_due" : "not_assessed";
        return { date: day, state, observation: null, canOpen: state === "not_assessed" };
      });
      const { effectiveFrom: from, retiredOn: to } = version;
      return {
        version,
        cells,
        stable,
        assessed,
        startsOn: from !== null && from > monday && from <= sunday ? from : null,
        lastDay: to !== null && to <= sunday ? addDays(to, -1) : null,
      };
    });
  return { dates, rows, counts };
}
