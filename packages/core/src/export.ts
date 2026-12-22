import { addDays } from "./dates";
import type { Assessment, PreceptVersion, Status } from "./model";
import { inOrder, isCancelled } from "./precepts";

const STATUS_NAMES: Record<Status, string> = {
  stable: "Stable",
  fragile: "Fragile",
  breached: "Breached",
};

const COLUMNS = [
  "Date",
  "Precept",
  "Boundary",
  "Status",
  "Observation",
  "Precept first day",
  "Precept last day",
];

/** Spreadsheets run a cell that starts like this as a formula, and "- a note" becomes an error. */
const LOOKS_LIKE_FORMULA = /^[=+\-@\t\r]/;

function cell(value: string | null): string {
  if (value === null) return "";
  const text = LOOKS_LIKE_FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * Everything a person has recorded, as one spreadsheet file.
 *
 * Each review is a row, oldest first, with the precept as it was worded that day. Precepts that were
 * never reviewed follow, without a date or status. Days that were not reviewed are left out, because
 * a missing assessment says nothing about the day.
 */
export function exportHistory(
  versions: readonly PreceptVersion[],
  assessments: readonly Assessment[],
): string {
  const ordered = inOrder(versions);
  const place = new Map(ordered.map((v, index) => [v.id, index]));
  const describe = (v: PreceptVersion, review?: Assessment): (string | null)[] => [
    review?.date ?? null,
    v.title,
    v.boundary,
    review ? STATUS_NAMES[review.status] : null,
    review?.observation ?? null,
    v.effectiveFrom,
    v.retiredOn && addDays(v.retiredOn, -1),
  ];

  const reviewed = assessments
    .map((review) => {
      const index = place.get(review.versionId);
      const version = index === undefined ? undefined : ordered[index];
      // Leaving a review out silently would make the file look complete when it isn't.
      if (index === undefined || !version) throw new Error("A review has no precept");
      return { review, version, index };
    })
    .sort((a, b) =>
      a.review.date === b.review.date ? a.index - b.index : a.review.date < b.review.date ? -1 : 1,
    );
  const seen = new Set(assessments.map((a) => a.versionId));
  const rows = [
    COLUMNS,
    ...reviewed.map(({ review, version }) => describe(version, review)),
    ...ordered.filter((v) => !seen.has(v.id) && !isCancelled(v)).map((v) => describe(v)),
  ];
  // The mark at the start tells Excel the text is UTF-8, so accents and other scripts survive.
  return `\uFEFF${rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("")}`;
}
