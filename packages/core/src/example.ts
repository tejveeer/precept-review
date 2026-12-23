import { addDays, type PlainDate } from "./dates";
import type { Assessment, PreceptVersion, Status } from "./model";
import { currentVersions } from "./precepts";
import { buildWeek, type Week } from "./week";

const LETTERS: Record<string, Status> = { S: "stable", F: "fragile", B: "breached" };
/** Monday to Sunday. A dash is a day without a review. */
const PATTERNS = ["SSS-SSS", "SFS-SSS", "SSB-SFS", "SSS-FSS", "FSS-SSS"];
/** Fits any precept, since people write their own. */
const OBSERVATION = "It was a long day, and I noticed only afterwards.";

/**
 * A made-up week of someone's own precepts, to show in the tour what Week looks like. It is only for
 * showing: nothing here may be saved or counted.
 */
export function exampleWeek(
  versions: readonly PreceptVersion[],
  monday: PlainDate,
): { week: Week; pick: { versionId: string; date: PlainDate } | null } {
  const list = currentVersions(versions).map((v) => ({ ...v, effectiveFrom: null }));
  const assessments = list.flatMap((version, row): Assessment[] =>
    Array.from(PATTERNS[row % PATTERNS.length] ?? "").flatMap((letter, day) => {
      const status = LETTERS[letter];
      return status
        ? [{ versionId: version.id, date: addDays(monday, day), status, observation: null }]
        : [];
    }),
  );
  // Beside the first day that wasn't Stable, or the first of all in a list of one.
  const noted = assessments.find((a) => a.status !== "stable") ?? assessments[0];
  if (noted) noted.observation = OBSERVATION;
  const week = buildWeek(list, assessments, monday, addDays(monday, 6));
  for (const row of week.rows) for (const cell of row.cells) cell.canOpen = false;
  return { week, pick: noted ? { versionId: noted.versionId, date: noted.date } : null };
}
