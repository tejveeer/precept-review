import { addDays, isFutureDay, monthDates, monthStart, type PlainDate } from "./dates";
import { STATUSES, type Assessment, type PreceptVersion, type Status } from "./model";
import { appliesOn, inOrder, isCancelled } from "./precepts";

/** How many times each status was recorded. Days without a review are in none of the numbers. */
export interface Tally {
  counts: Record<Status, number>;
  assessed: number;
}

export interface PreceptTally extends Tally {
  version: PreceptVersion;
}

export interface MonthTally extends Tally {
  /** The first of the month. */
  month: PlainDate;
}

/** How many months are shown side by side. */
export const MONTHS_SHOWN = 6;

function tally(assessments: readonly Assessment[]): Tally {
  const counts = Object.fromEntries(
    STATUSES.map((status) => [status, assessments.filter((a) => a.status === status).length]),
  ) as Record<Status, number>;
  return { counts, assessed: assessments.length };
}

/**
 * The percentage of assessed days on which it was kept, which is Stable or Fragile. Null if none was
 * assessed. Rounding never hides a breach, nor a day it was kept.
 */
export function keptPercent({ counts, assessed }: Tally): number | null {
  if (assessed === 0) return null;
  const kept = assessed - counts.breached;
  if (kept === 0 || kept === assessed) return kept === 0 ? 0 : 100;
  return Math.min(99, Math.max(1, Math.round((kept / assessed) * 100)));
}

const inMonth = (assessments: readonly Assessment[], month: PlainDate) =>
  assessments.filter((a) => monthStart(a.date) === month);

/** Each precept's month, from the most breached to the least. Ties keep the person's order. */
export function preceptTallies(
  versions: readonly PreceptVersion[],
  assessments: readonly Assessment[],
  date: PlainDate,
  today: PlainDate,
): PreceptTally[] {
  const days = monthDates(date).filter((day) => !isFutureDay(day, today));
  const within = inMonth(assessments, monthStart(date));
  return inOrder(versions)
    .filter((v) => !isCancelled(v))
    .map((version) => ({ version, ...tally(within.filter((a) => a.versionId === version.id)) }))
    .filter(({ version, assessed }) => assessed > 0 || days.some((day) => appliesOn(version, day)))
    .sort((a, b) => b.counts.breached - a.counts.breached);
}

/** The first days of the months shown up to the one that contains `date`, oldest first. */
export function monthsUntil(date: PlainDate): PlainDate[] {
  const months = [monthStart(date)];
  while (months.length < MONTHS_SHOWN) months.unshift(monthStart(addDays(months[0] ?? date, -1)));
  return months;
}

/** One precept month by month, or all of them together. */
export const monthTallies = (
  assessments: readonly Assessment[],
  date: PlainDate,
  versionId: string | null,
): MonthTally[] =>
  monthsUntil(date).map((month) => ({
    month,
    ...tally(
      inMonth(assessments, month).filter((a) => versionId === null || a.versionId === versionId),
    ),
  }));
