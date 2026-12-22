import type { PlainDate } from "./dates";

export const STATUSES = ["stable", "fragile", "breached"] as const;
export type Status = (typeof STATUSES)[number];

/**
 * A precept as the person words it now, and the days it was on their list. Each precept has exactly
 * one; the name comes from when a change of meaning started a new version.
 */
export interface PreceptVersion {
  id: string;
  preceptId: string;
  /** The precept's place in the user's list. */
  position: number;
  title: string;
  /** Where the person draws the line, in their words. The app calls it "your line". */
  boundary: string | null;
  /** First day it applies. Null means it has always applied. */
  effectiveFrom: PlainDate | null;
  /** First day it no longer applies. Null means it is still on the list. */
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
