import { addDays, isFutureDay, monthDates, weekStart, type PlainDate } from "./dates";
import { STATUSES, type Assessment, type PreceptVersion, type Status } from "./model";
import { versionsForDay } from "./precepts";
import type { CellState } from "./week";

export interface MonthDay {
  date: PlainDate;
  state: CellState;
  /** How many of the day's precepts were assessed, out of `total`. */
  assessed: number;
  total: number;
}

export interface Month {
  /** Monday to Sunday. Null where the week reaches into another month. */
  weeks: (MonthDay | null)[][];
  /** Days, not precepts. */
  counts: Record<Status, number>;
}

/**
 * One status for a whole day: Breached if any precept was, or else Fragile if any was. It is Stable
 * only when every precept was assessed as Stable, so a gap is never taken for it.
 */
function dayStatus(statuses: readonly Status[], total: number): Status | "not_assessed" {
  if (statuses.includes("breached")) return "breached";
  if (statuses.includes("fragile")) return "fragile";
  return total > 0 && statuses.length === total ? "stable" : "not_assessed";
}

/** Builds the calendar for the month that contains `date`. */
export function buildMonth(
  versions: readonly PreceptVersion[],
  assessments: readonly Assessment[],
  date: PlainDate,
  today: PlainDate,
): Month {
  const dates = monthDates(date);
  const days = new Map(
    dates.map((day): [PlainDate, MonthDay] => {
      const listed = versionsForDay(versions, assessments, day);
      const ids = new Set(listed.map((v) => v.id));
      const statuses = assessments
        .filter((a) => a.date === day && ids.has(a.versionId))
        .map((a) => a.status);
      const status = dayStatus(statuses, listed.length);
      const state =
        status !== "not_assessed"
          ? status
          : listed.length === 0
            ? "not_in_effect"
            : isFutureDay(day, today)
              ? "not_yet_due"
              : "not_assessed";
      return [day, { date: day, state, assessed: statuses.length, total: listed.length }];
    }),
  );
  const mondays = [...new Set(dates.map(weekStart))];
  return {
    weeks: mondays.map((monday) =>
      Array.from({ length: 7 }, (_, i) => days.get(addDays(monday, i)) ?? null),
    ),
    counts: Object.fromEntries(
      STATUSES.map((status) => [
        status,
        [...days.values()].filter((d) => d.state === status).length,
      ]),
    ) as Record<Status, number>,
  };
}
