import type {
  Assessment,
  PlainDate,
  PreceptOperation,
  PreceptVersion,
  saveDayEntries,
} from "@precept-review/core";

/** Where a journal is kept: in an account (api.ts), or only on this device (device-journal.ts). */
export interface JournalStore {
  /** Every assessment from one date to another, both included. */
  loadAssessments: (from: PlainDate, to: PlainDate) => Promise<Assessment[]>;
  /** Saves one day's review, all of it or none of it, and returns that day's assessments. */
  saveDay: (day: PlainDate, entries: ReturnType<typeof saveDayEntries>) => Promise<Assessment[]>;
  /** Every precept and review, as the text of one file. */
  loadHistoryFile: () => Promise<string>;
  saveTimeZone: (timeZone: string) => Promise<void>;
  changePrecepts: (
    operations: readonly PreceptOperation[],
    versions: readonly PreceptVersion[],
  ) => Promise<void>;
  reorderPrecepts: (preceptIds: readonly string[]) => Promise<void>;
  /** Deletes every precept and review, and the time zone. */
  erase: () => Promise<void>;
}

/** The last day there is, for everything from some day on. */
export const LAST_DAY: PlainDate = "9999-12-31";
