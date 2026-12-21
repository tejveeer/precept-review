import { addDays, isPlainDate, type PlainDate } from "./dates";
import { LIMITS, textLength, textOrNull, type Assessment, type PreceptVersion } from "./model";
import { isCancelled, overlaps } from "./precepts";

export type PreceptEdit =
  | { type: "add"; title: string; boundary: string | null }
  | {
      type: "edit";
      versionId: string;
      title: string;
      boundary: string | null;
      /** The user says only the wording changed, not the meaning. */
      wordingOnly: boolean;
    }
  | { type: "remove"; versionId: string };

/** What to write. All operations of one plan must be saved together or not at all. */
export type PreceptOperation =
  | { type: "create"; title: string; boundary: string | null; effectiveFrom: PlainDate }
  | { type: "update"; versionId: string; title: string; boundary: string | null }
  | {
      /** Retires a version on `effectiveFrom` and starts its successor the same day. */
      type: "replace";
      versionId: string;
      title: string;
      boundary: string | null;
      effectiveFrom: PlainDate;
      /** Moves the old version's assessments on or after `effectiveFrom` to the new one. */
      moveAssessments: boolean;
    }
  | { type: "retire"; versionId: string; retiredOn: PlainDate }
  /** Cancels a version before it starts. The version it was to replace, if any, carries on. */
  | { type: "cancel"; versionId: string; reopenVersionId: string | null };

export type ChangeProblem =
  | { type: "invalid_date" }
  | { type: "title_missing"; edit: number }
  | { type: "too_long"; edit: number; field: "title" | "boundary"; limit: number }
  /** The version is gone, already has an end date, or was edited twice. */
  | { type: "not_editable"; versionId: string }
  | { type: "title_taken"; title: string }
  /** The change would start before the version itself did. */
  | { type: "before_start"; versionId: string; startsOn: PlainDate }
  /** Removing on this date would orphan assessments. `earliestDate` would keep them all. */
  | { type: "removal_has_assessments"; versionIds: string[]; earliestDate: PlainDate }
  /** Ask whether these days were judged by the new meaning, then plan again. */
  | {
      type: "change_has_assessments";
      versions: { versionId: string; count: number }[];
      /** If the answer is no, plan again with this start date. */
      dateAfterLast: PlainDate;
    };

export type ChangePlan =
  { ok: true; operations: PreceptOperation[] } | { ok: false; problem: ChangeProblem };

export interface ChangeRequest {
  versions: readonly PreceptVersion[];
  /** Must hold every assessment on or after the earlier of `applyFrom` and `today`. */
  assessments: readonly Assessment[];
  today: PlainDate;
  /** "Changes apply from". */
  applyFrom: PlainDate;
  edits: readonly PreceptEdit[];
  /** The user confirmed that assessments already made were judged by the new meaning. */
  moveAssessments?: boolean;
}

/** Today, or tomorrow once today has an assessment. */
export const defaultApplyFrom = (
  assessments: readonly Assessment[],
  today: PlainDate,
): PlainDate => (assessments.some((a) => a.date === today) ? addDays(today, 1) : today);

const lastDate = (list: readonly Assessment[]): PlainDate =>
  list.reduce((last, a) => (a.date > last ? a.date : last), "");

const fail = (problem: ChangeProblem): ChangePlan => ({ ok: false, problem });

const titleKey = (title: string): string => title.trim().toLowerCase();

/** Turns edits from the Precepts tab into operations, or says what must be settled first. */
export function planChanges(request: ChangeRequest): ChangePlan {
  const { versions, assessments, today, applyFrom, edits, moveAssessments = false } = request;
  if (!isPlainDate(applyFrom)) return fail({ type: "invalid_date" });

  const operations: PreceptOperation[] = [];
  const seen = new Set<string>();
  const removals: { versionId: string; assessed: Assessment[] }[] = [];
  const changes: { versionId: string; assessed: Assessment[] }[] = [];

  for (const [index, edit] of edits.entries()) {
    let title = "";
    let boundary: string | null = null;
    if (edit.type !== "remove") {
      title = edit.title.trim();
      boundary = textOrNull(edit.boundary);
      if (!title) return fail({ type: "title_missing", edit: index });
      for (const [field, text] of [
        ["title", title],
        ["boundary", boundary ?? ""],
      ] as const)
        if (textLength(text) > LIMITS[field])
          return fail({ type: "too_long", edit: index, field, limit: LIMITS[field] });
    }
    if (edit.type === "add") {
      operations.push({ type: "create", title, boundary, effectiveFrom: applyFrom });
      continue;
    }

    const { versionId } = edit;
    const version = versions.find((v) => v.id === versionId);
    if (!version || version.retiredOn !== null || seen.has(versionId))
      return fail({ type: "not_editable", versionId });
    seen.add(versionId);

    const own = assessments.filter((a) => a.versionId === versionId);
    const start = version.effectiveFrom;
    // A user who travels can have assessed a version that has not started in their new zone.
    const notStarted = start !== null && start > today && own.length === 0;

    if (edit.type === "remove" && notStarted) {
      const previous = versions.find(
        (v) => v.preceptId === version.preceptId && v.retiredOn === start && !isCancelled(v),
      );
      operations.push({ type: "cancel", versionId, reopenVersionId: previous?.id ?? null });
      continue;
    }
    if (edit.type === "edit") {
      if (title === version.title && boundary === version.boundary) continue;
      if (edit.wordingOnly || start === applyFrom || notStarted) {
        operations.push({ type: "update", versionId, title, boundary });
        continue;
      }
    }

    if (start !== null && start > applyFrom)
      return fail({ type: "before_start", versionId, startsOn: start });
    const assessed = own.filter((a) => a.date >= applyFrom);
    if (edit.type === "remove") {
      if (assessed.length) removals.push({ versionId, assessed });
      operations.push({ type: "retire", versionId, retiredOn: applyFrom });
    } else {
      if (assessed.length) changes.push({ versionId, assessed });
      operations.push({
        type: "replace",
        versionId,
        title,
        boundary,
        effectiveFrom: applyFrom,
        moveAssessments: assessed.length > 0,
      });
    }
  }

  const taken = findTakenTitle(versions, operations);
  if (taken !== null) return fail({ type: "title_taken", title: taken });

  if (removals.length)
    return fail({
      type: "removal_has_assessments",
      versionIds: removals.map((r) => r.versionId),
      earliestDate: addDays(lastDate(removals.flatMap((r) => r.assessed)), 1),
    });
  if (changes.length && !moveAssessments)
    return fail({
      type: "change_has_assessments",
      versions: changes.map((c) => ({ versionId: c.versionId, count: c.assessed.length })),
      dateAfterLast: addDays(lastDate(changes.flatMap((c) => c.assessed)), 1),
    });
  return { ok: true, operations };
}

/** Finds a new or changed title that would share a day with the same title on another version. */
function findTakenTitle(
  versions: readonly PreceptVersion[],
  operations: readonly PreceptOperation[],
): string | null {
  interface Entry {
    title: string;
    effectiveFrom: PlainDate | null;
    retiredOn: PlainDate | null;
    touched: boolean;
  }
  const entries = new Map<string, Entry>(versions.map((v) => [v.id, { ...v, touched: false }]));
  const added: Entry[] = [];
  for (const op of operations) {
    if (op.type === "create" || op.type === "replace")
      added.push({
        title: op.title,
        effectiveFrom: op.effectiveFrom,
        retiredOn: null,
        touched: true,
      });
    if (op.type === "create") continue;
    const entry = entries.get(op.versionId);
    if (!entry) continue;
    if (op.type === "update") Object.assign(entry, { title: op.title, touched: true });
    else if (op.type === "cancel") {
      entry.retiredOn = entry.effectiveFrom;
      const reopened = entries.get(op.reopenVersionId ?? "");
      if (reopened) Object.assign(reopened, { retiredOn: null, touched: true });
    } else entry.retiredOn = op.type === "retire" ? op.retiredOn : op.effectiveFrom;
  }
  const all = [...entries.values(), ...added];
  for (const entry of all)
    if (
      entry.touched &&
      all.some(
        (o) => o !== entry && titleKey(o.title) === titleKey(entry.title) && overlaps(o, entry),
      )
    )
      return entry.title;
  return null;
}
