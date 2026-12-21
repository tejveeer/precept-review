import { LIMITS, textLength, textOrNull, type Assessment, type Status } from "./model";
import type { PlainDate } from "./dates";

/** One precept on one day, as shown on screen. A null status means not assessed. */
export interface Entry {
  status: Status | null;
  observation: string;
}

/** What the user has entered, beside what was saved when they started. */
export interface DraftEntry {
  base: Entry;
  value: Entry;
}

/** Unsaved entries for one day, by version ID. Holds only entries that differ from `base`. */
export type DayDraft = Readonly<Record<string, DraftEntry>>;
/** Saved entries for one day, by version ID. A missing key means not assessed. */
export type SavedDay = Readonly<Record<string, Entry>>;

const NOT_ASSESSED: Entry = { status: null, observation: "" };

const same = (a: Entry, b: Entry): boolean =>
  a.status === b.status && a.observation === b.observation;

export const savedDay = (assessments: readonly Assessment[], date: PlainDate): SavedDay =>
  Object.fromEntries(
    assessments
      .filter((a) => a.date === date)
      .map((a) => [a.versionId, { status: a.status, observation: a.observation ?? "" }]),
  );

export const savedEntry = (saved: SavedDay, versionId: string): Entry =>
  saved[versionId] ?? NOT_ASSESSED;

export const currentEntry = (draft: DayDraft, saved: SavedDay, versionId: string): Entry =>
  draft[versionId]?.value ?? savedEntry(saved, versionId);

const without = (draft: DayDraft, versionId: string): DayDraft =>
  Object.fromEntries(Object.entries(draft).filter(([id]) => id !== versionId));

export function editEntry(
  draft: DayDraft,
  saved: SavedDay,
  versionId: string,
  change: Partial<Entry>,
): DayDraft {
  const base = draft[versionId]?.base ?? savedEntry(saved, versionId);
  const value = { ...currentEntry(draft, saved, versionId), ...change };
  return same(value, base) ? without(draft, versionId) : { ...draft, [versionId]: { base, value } };
}

/** Pressing the selected status clears it, but only while nothing is saved for it yet. */
export function pressStatus(
  draft: DayDraft,
  saved: SavedDay,
  versionId: string,
  status: Status,
): DayDraft {
  const clears =
    currentEntry(draft, saved, versionId).status === status &&
    savedEntry(saved, versionId).status === null;
  return editEntry(draft, saved, versionId, { status: clears ? null : status });
}

/** Fills the draft only. Observations are kept and nothing is saved. */
export const markAllStable = (
  draft: DayDraft,
  saved: SavedDay,
  versionIds: readonly string[],
): DayDraft =>
  versionIds.reduce((next, id) => editEntry(next, saved, id, { status: "stable" }), draft);

export interface DaySummary {
  unsaved: number;
  /** Counts saved assessments only, so an unsaved entry is still not assessed. */
  notAssessed: number;
}

export const summarizeDay = (
  draft: DayDraft,
  saved: SavedDay,
  versionIds: readonly string[],
): DaySummary => ({
  unsaved: Object.keys(draft).length,
  notAssessed: versionIds.filter((id) => savedEntry(saved, id).status === null).length,
});

export interface AssessmentWrite {
  versionId: string;
  status: Status;
  observation: string | null;
}

export type DaySavePlan =
  | { ok: true; writes: AssessmentWrite[] }
  | { ok: false; problem: "status_missing" | "observation_too_long"; versionIds: string[] }
  /** Saved elsewhere since. Show `draft` over the latest entries and let the user save again. */
  | { ok: false; problem: "changed_elsewhere"; versionIds: string[]; draft: DayDraft };

/** Checks a day's draft against the latest saved entries and lists what to write. */
export function planDaySave(draft: DayDraft, latest: SavedDay): DaySavePlan {
  const writes: AssessmentWrite[] = [];
  const missing: string[] = [];
  const tooLong: string[] = [];
  const changed: string[] = [];
  for (const [versionId, { base, value }] of Object.entries(draft)) {
    const observation = textOrNull(value.observation);
    if (textLength(observation ?? "") > LIMITS.observation) tooLong.push(versionId);
    if (!same(base, savedEntry(latest, versionId))) changed.push(versionId);
    if (value.status === null) {
      if (observation !== null) missing.push(versionId);
    } else if (value.status !== base.status || observation !== textOrNull(base.observation))
      writes.push({ versionId, status: value.status, observation });
  }
  if (missing.length) return { ok: false, problem: "status_missing", versionIds: missing };
  if (tooLong.length) return { ok: false, problem: "observation_too_long", versionIds: tooLong };
  if (changed.length)
    return {
      ok: false,
      problem: "changed_elsewhere",
      versionIds: changed,
      draft: rebaseDraft(draft, latest),
    };
  return { ok: true, writes };
}

/** Moves a draft onto newer saved entries. Fields the user did not edit take the newer value. */
export function rebaseDraft(draft: DayDraft, latest: SavedDay): DayDraft {
  const next: Record<string, DraftEntry> = {};
  for (const [versionId, { base, value }] of Object.entries(draft)) {
    const newer = savedEntry(latest, versionId);
    const merged: Entry = {
      status: value.status === base.status ? newer.status : value.status,
      observation: value.observation === base.observation ? newer.observation : value.observation,
    };
    if (!same(merged, newer)) next[versionId] = { base: newer, value: merged };
  }
  return next;
}
