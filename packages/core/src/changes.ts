import { addDays, weekStart, type PlainDate } from "./dates";
import { LIMITS, textLength, textOrNull, type Assessment, type PreceptVersion } from "./model";

export type PreceptEdit =
  | { type: "add"; title: string; boundary: string | null }
  | { type: "edit"; versionId: string; title: string; boundary: string | null }
  | { type: "remove"; versionId: string };

/** What to write. All operations of one plan must be saved together or not at all. */
export type PreceptOperation =
  | { type: "create"; title: string; boundary: string | null; effectiveFrom: PlainDate }
  | { type: "update"; versionId: string; title: string; boundary: string | null }
  | { type: "retire"; versionId: string; retiredOn: PlainDate }
  /** Brings a removed precept back, with its reviews. */
  | { type: "restore"; versionId: string; title: string; boundary: string | null };

export type ChangeProblem =
  | { type: "title_missing"; edit: number }
  | { type: "too_long"; edit: number; field: "title" | "boundary"; limit: number }
  /** The precept is gone, already removed, or was edited twice. */
  | { type: "not_editable"; versionId: string }
  | { type: "title_taken"; title: string };

export type ChangePlan =
  { ok: true; operations: PreceptOperation[] } | { ok: false; problem: ChangeProblem };

export interface ChangeRequest {
  versions: readonly PreceptVersion[];
  /** Must hold every assessment on or after `today`. */
  assessments: readonly Assessment[];
  today: PlainDate;
  edits: readonly PreceptEdit[];
}

const fail = (problem: ChangeProblem): ChangePlan => ({ ok: false, problem });

const titleKey = (title: string): string => title.trim().toLowerCase();

/**
 * Turns edits from the Precepts tab into operations, or says what must be settled first.
 *
 * A new wording replaces the old one everywhere. A removed precept keeps its reviews: its last day
 * is yesterday, or its last reviewed day if that is later.
 */
export function planChanges({ versions, assessments, today, edits }: ChangeRequest): ChangePlan {
  const operations: PreceptOperation[] = [];
  const added: { title: string; boundary: string | null }[] = [];
  /** The title each current precept will have. Removed ones drop out. */
  const titles = new Map(versions.filter((v) => v.retiredOn === null).map((v) => [v.id, v.title]));
  const seen = new Set<string>();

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
      added.push({ title, boundary });
      continue;
    }

    const { versionId } = edit;
    const version = versions.find((v) => v.id === versionId);
    if (!version || version.retiredOn !== null || seen.has(versionId))
      return fail({ type: "not_editable", versionId });
    seen.add(versionId);

    if (edit.type === "remove") {
      titles.delete(versionId);
      const retiredOn = assessments
        .filter((a) => a.versionId === versionId)
        .map((a) => addDays(a.date, 1))
        // The precept may start after today for someone who has travelled west.
        .concat(version.effectiveFrom ?? today)
        .reduce((last, date) => (date > last ? date : last), today);
      operations.push({ type: "retire", versionId, retiredOn });
    } else if (title !== version.title || boundary !== version.boundary) {
      titles.set(versionId, title);
      operations.push({ type: "update", versionId, title, boundary });
    }
  }

  // Adding back what was removed this week continues it, so no week lists the same precept twice.
  const monday = weekStart(today);
  for (const { title, boundary } of added) {
    const same = (v: PreceptVersion) => titleKey(v.title) === titleKey(title) && !titles.has(v.id);
    const removed = versions.find((v) => v.retiredOn === null && same(v));
    const former = versions.find((v) => v.retiredOn !== null && v.retiredOn > monday && same(v));
    if (removed) {
      const at = operations.findIndex((op) => op.type === "retire" && op.versionId === removed.id);
      operations[at] = { type: "update", versionId: removed.id, title, boundary };
      titles.set(removed.id, title);
    } else if (former) {
      operations.push({
        type: "restore",
        versionId: former.id,
        title,
        boundary: boundary ?? former.boundary,
      });
      titles.set(former.id, title);
    } else {
      operations.push({ type: "create", title, boundary, effectiveFrom: today });
      titles.set(`added ${String(titles.size)}`, title);
    }
  }

  // Only what this plan touches can clash, but the rest already has distinct titles.
  const taken = new Set<string>();
  for (const title of titles.values()) {
    if (taken.has(titleKey(title))) return fail({ type: "title_taken", title });
    taken.add(titleKey(title));
  }
  return { ok: true, operations };
}
