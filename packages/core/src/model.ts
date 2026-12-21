import type { PlainDate } from "./dates";

export const STATUSES = ["stable", "fragile", "breached"] as const;
export type Status = (typeof STATUSES)[number];

/** One wording and meaning of a precept, in effect for one stretch of time. */
export interface PreceptVersion {
  id: string;
  /** Shared by every version of the same precept. */
  preceptId: string;
  /** The precept's place in the user's list, shared by all its versions. */
  position: number;
  title: string;
  boundary: string | null;
  /** First day it applies. Null means it has always applied. */
  effectiveFrom: PlainDate | null;
  /** First day it no longer applies. Null means it is still open. */
  retiredOn: PlainDate | null;
}

export interface Assessment {
  versionId: string;
  date: PlainDate;
  status: Status;
  observation: string | null;
}

export const LIMITS = { title: 120, boundary: 500, observation: 2000 } as const;

/** Counts characters the way Postgres `char_length` does, so both sides agree on limits. */
export const textLength = (text: string): number => Array.from(text).length;

/** Trims text and turns blank text into null. */
export const textOrNull = (text: string | null): string | null => text?.trim() || null;
