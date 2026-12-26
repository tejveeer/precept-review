import { addDays, monthDates, weekDates, type PlainDate } from "./dates";
import type { Assessment, PreceptVersion, Status } from "./model";
import { buildMonth, type Month } from "./month";
import { monthsUntil } from "./practice";
import { currentVersions } from "./precepts";
import { buildWeek, type Week } from "./week";

const LETTERS: Record<string, Status> = { S: "stable", F: "fragile", B: "breached" };
/** Each precept's week, Monday to Sunday, from the last precept up. A dash is a day without a review. */
const WEEKS = [
  "SFS-SSS",
  "SSS-SSS",
  "SSB-SFS",
  "SSS-FSS",
  "FSS-SSS",
  "SSS-SSS",
  "SFS-SSS",
  "SSS-SSS",
];
/** The whole days of a month, from the first. */
const DAYS = "SSFSS-SSSBSSSSFSSSS-SSFSSSSBSSS";
/** These fit any precept, since people write their own. */
const OBSERVATIONS: Record<Status, string> = {
  stable: "It came up once, and I let it pass.",
  fragile: "It was close. I noticed just in time.",
  breached: "It was a long day, and I noticed only afterwards.",
};
const SATURDAY = 5;

/** The person's own precepts, as if they had always been on the list. */
const ownPrecepts = (versions: readonly PreceptVersion[]) =>
  currentVersions(versions).map((v) => ({ ...v, effectiveFrom: null }));

/**
 * A made-up week of someone's own precepts, to show in the tour what Review looks like. It is only for
 * showing: nothing here may be saved or counted. `square`, `day` and `precept` are what the tour selects:
 * the last precept, because on a phone the tour's own words may cover the first.
 */
export function exampleWeek(
  versions: readonly PreceptVersion[],
  monday: PlainDate,
): {
  week: Week;
  square: { versionId: string; date: PlainDate } | null;
  day: { versionId: null; date: PlainDate } | null;
  precept: { versionId: string; date: null } | null;
} {
  const list = ownPrecepts(versions);
  const assessments = list.flatMap((version, row): Assessment[] =>
    weekDates(monday).flatMap((date, day) => {
      const status = LETTERS[WEEKS[(list.length - 1 - row) % WEEKS.length]?.[day] ?? ""];
      if (!status) return [];
      const noted = status !== "stable" || (row === list.length - 1 && day === SATURDAY);
      const observation = noted ? OBSERVATIONS[status] : null;
      return [{ versionId: version.id, date, status, observation }];
    }),
  );
  const week = buildWeek(list, assessments, monday, addDays(monday, 6));
  for (const row of week.rows) for (const cell of row.cells) cell.canOpen = false;
  const last = list.at(-1)?.id;
  const first = assessments.find((a) => a.versionId === last && a.observation !== null);
  return {
    week,
    square: first ? { versionId: first.versionId, date: first.date } : null,
    // Always has something to read, since the last precept has an observation there.
    day: first ? { versionId: null, date: addDays(monday, SATURDAY) } : null,
    precept: first ? { versionId: first.versionId, date: null } : null,
  };
}

/** Made-up reviews of the months shown together, up to the one with `date`, under the same rule. */
export function exampleHistory(versions: readonly PreceptVersion[], date: PlainDate): Assessment[] {
  const list = ownPrecepts(versions);
  return monthsUntil(date)
    .reverse()
    .flatMap((month, ago) =>
      monthDates(month).flatMap((day, i): Assessment[] => {
        const status = LETTERS[DAYS[i] ?? ""];
        if (!status) return [];
        return list.map((version, row) => {
          // In the latest month one precept decides the day. Before it, the further back, the more was
          // breached.
          const chance = (i * 7 + row * 3) % 20;
          const earlier = chance < ago ? "breached" : chance < ago * 2 ? "fragile" : "stable";
          return {
            versionId: version.id,
            date: day,
            status: ago === 0 && row === i % list.length ? status : earlier,
            observation: null,
          };
        });
      }),
    );
}

/** The calendar of the latest of those months. */
export function exampleMonth(versions: readonly PreceptVersion[], date: PlainDate): Month {
  const last = monthDates(date).at(-1) ?? date;
  return buildMonth(ownPrecepts(versions), exampleHistory(versions, date), date, last);
}
