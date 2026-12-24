import {
  changePreceptsOperations,
  exportHistory,
  planMove,
  type saveDayEntries,
  type Assessment,
  type DeviceJournal,
  type PlainDate,
  type PreceptOperation,
  type PreceptVersion,
} from "@precept-review/core";
import {
  CannotUnlock,
  lockPrecept,
  lockReview,
  unlockPrecept,
  unlockReview,
} from "@precept-review/core/journal-lock";
import { AppError } from "./errors";
import {
  forgetJournal,
  openedJournal,
  openWith,
  recallJournal,
  rememberJournal,
  type Journal,
} from "./journal";
import { LAST_DAY, type JournalStore } from "./journal-store";
import { supabase } from "./supabase";

export interface Account {
  /** Null until the first run is finished. */
  timeZone: string | null;
  versions: PreceptVersion[];
  /** Names the lock on the journal. Null while it is readable to the server. */
  lock: string | null;
  /** This device doesn't have the journal key yet, so `versions` is empty. */
  needsKey: boolean;
}

/** Either readable or locked, never both. */
interface VersionRow {
  id: string;
  precept_id: string;
  title: string | null;
  boundary: string | null;
  locked: string | null;
  updated_at: string;
  effective_from: string | null;
  retired_on: string | null;
  precepts: { position: number };
}

export async function loadAccount(userId: string): Promise<Account> {
  const profile = await supabase
    .from("profiles")
    .select("timezone, journal_lock")
    .maybeSingle<{ timezone: string; journal_lock: string | null }>();
  if (profile.error) throw profile.error;
  const lock = profile.data?.journal_lock ?? null;
  const journal = await recallJournal(userId, lock);
  const rows = await loadVersionRows();
  // With nothing written yet there is nothing to open, so the first run just goes on.
  const needsKey = lock !== null && !journal && rows.length > 0;
  return {
    timeZone: profile.data?.timezone ?? null,
    versions: needsKey ? [] : await readVersions(rows, journal),
    lock,
    needsKey,
  };
}

/** The API returns at most this many rows at a time. */
const PAGE = 1000;
const FIRST_DAY: PlainDate = "0001-01-01";

/**
 * The locked text of what was last loaded, by precept, or by precept and day. Saving sends it back,
 * so that the database can tell whether anything changed since.
 */
const seen = new Map<string, string>();
/** Which precept each version belongs to. Reviews are locked to the precept. */
const preceptIds = new Map<string, string>();

/** Checks a key against the first precept, and keeps it on this device if it opens it. */
export async function tryJournalKey(journalKey: string, userId: string): Promise<void> {
  const [profile, [row]] = await Promise.all([
    supabase.from("profiles").select("journal_lock").maybeSingle<{ journal_lock: string | null }>(),
    loadVersionRows(),
  ]);
  if (profile.error) throw profile.error;
  // Unlocked on another device meanwhile. Loading the account again shows it.
  if (!profile.data?.journal_lock || !row?.locked) return;
  const journal = await openWith(journalKey, userId, profile.data.journal_lock);
  try {
    await unlockPrecept(journal.key, { userId, preceptId: row.precept_id }, row.locked);
  } catch (error) {
    if (error instanceof CannotUnlock) throw new AppError("That key doesn’t open this journal.");
    throw error;
  }
  await rememberJournal(journal);
}

async function loadVersionRows(): Promise<VersionRow[]> {
  const rows: VersionRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("precept_versions")
      .select(
        "id, precept_id, title, boundary, locked, updated_at, effective_from, retired_on, precepts!inner(position)",
      )
      .order("id")
      .range(rows.length, rows.length + PAGE - 1)
      .overrideTypes<VersionRow[], { merge: false }>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  for (const row of rows) preceptIds.set(row.id, row.precept_id);
  return rows;
}

const readVersions = (
  rows: readonly VersionRow[],
  journal: Journal | null,
): Promise<PreceptVersion[]> =>
  Promise.all(
    rows.map(async (row) => {
      if (row.locked !== null) seen.set(row.id, row.locked);
      const text =
        row.locked === null
          ? { title: row.title ?? "", boundary: row.boundary }
          : await unlockPrecept(
              keyOf(journal),
              { userId: ownerOf(journal), preceptId: row.precept_id },
              row.locked,
            );
      return {
        id: row.id,
        preceptId: row.precept_id,
        position: row.precepts.position,
        ...text,
        effectiveFrom: row.effective_from,
        retiredOn: row.retired_on,
      };
    }),
  );

/** Locked since the app last looked, or with another key. Loading the account again asks for it. */
const opened = (journal: Journal | null): Journal => {
  if (!journal) throw new Error("lock_changed");
  return journal;
};
const keyOf = (journal: Journal | null) => opened(journal).key;
const ownerOf = (journal: Journal | null) => opened(journal).userId;

function preceptOf(versionId: string): string {
  const id = preceptIds.get(versionId);
  if (!id) throw new Error("stale");
  return id;
}

async function saveTimeZone(userId: string, timezone: string): Promise<void> {
  const { error } = await supabase.from("profiles").upsert({ user_id: userId, timezone });
  if (error) throw error;
}

async function changePrecepts(
  operations: readonly PreceptOperation[],
  versions: readonly PreceptVersion[],
): Promise<void> {
  const journal = openedJournal();
  if (journal) {
    await changeLockedPrecepts(journal, operations, versions);
    return;
  }
  const { error } = await supabase.rpc("change_precepts", {
    operations: changePreceptsOperations(operations, versions),
  });
  if (error) throw error;
}

async function changeLockedPrecepts(
  { userId, lock, key }: Journal,
  operations: readonly PreceptOperation[],
  versions: readonly PreceptVersion[],
): Promise<void> {
  const locked = await Promise.all(
    operations.map(async (op) => {
      if (op.type === "create") {
        const preceptId = crypto.randomUUID();
        return {
          type: op.type,
          precept_id: preceptId,
          locked: await lockPrecept(key, { userId, preceptId }, op),
          effective_from: op.effectiveFrom,
        };
      }
      const version = versions.find((v) => v.id === op.versionId);
      const change =
        op.type === "retire"
          ? { retired_on: op.retiredOn }
          : {
              locked: await lockPrecept(key, { userId, preceptId: preceptOf(op.versionId) }, op),
            };
      return {
        type: op.type,
        version_id: op.versionId,
        ...change,
        expected: {
          locked: seen.get(op.versionId) ?? null,
          effective_from: version?.effectiveFrom ?? null,
          retired_on: version?.retiredOn ?? null,
        },
      };
    }),
  );
  const { error } = await supabase.rpc("change_locked_precepts", { lock, operations: locked });
  if (error) throw error;
}

async function reorderPrecepts(preceptIds: readonly string[]): Promise<void> {
  const { error } = await supabase.rpc("reorder_precepts", { precept_ids: preceptIds });
  if (error) throw error;
}

interface AssessmentRow {
  version_id: string;
  date: string;
  status: Assessment["status"] | null;
  observation: string | null;
  locked: string | null;
  updated_at: string;
}

const readAssessments = (
  rows: readonly AssessmentRow[],
  journal: Journal | null,
): Promise<Assessment[]> =>
  Promise.all(
    rows.map(async ({ version_id: versionId, date, status, observation, locked }) => {
      if (locked !== null) {
        seen.set(`${versionId} ${date}`, locked);
        const place = { userId: ownerOf(journal), preceptId: preceptOf(versionId), date };
        return { versionId, date, ...(await unlockReview(keyOf(journal), place, locked)) };
      }
      // The database allows only locked reviews to have no status here. Never guess one.
      if (status === null) throw new Error("stale");
      return { versionId, date, status, observation };
    }),
  );

async function loadAssessments(from: PlainDate, to: PlainDate): Promise<Assessment[]> {
  const rows = await loadAssessmentRows(from, to);
  // A precept added on another device since the list was loaded.
  if (rows.some((row) => row.locked !== null && !preceptIds.has(row.version_id)))
    await loadVersionRows();
  return readAssessments(rows, openedJournal());
}

async function loadAssessmentRows(from: PlainDate, to: PlainDate): Promise<AssessmentRow[]> {
  const rows: AssessmentRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("assessments")
      .select("version_id, date, status, observation, locked, updated_at")
      .gte("date", from)
      .lte("date", to)
      .order("id")
      .range(rows.length, rows.length + PAGE - 1)
      .overrideTypes<AssessmentRow[], { merge: false }>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

async function saveDay(
  day: PlainDate,
  entries: ReturnType<typeof saveDayEntries>,
): Promise<Assessment[]> {
  const journal = openedJournal();
  const saved = journal
    ? await supabase.rpc("save_locked_day", {
        day,
        lock: journal.lock,
        entries: await Promise.all(
          entries.map(async ({ version_id, status, observation }) => {
            const place = { userId: journal.userId, preceptId: preceptOf(version_id), date: day };
            return {
              version_id,
              locked: await lockReview(journal.key, place, { status, observation }),
              // The app has just compared what it held with what the person started from.
              expected_locked: seen.get(`${version_id} ${day}`) ?? null,
            };
          }),
        ),
      })
    : await supabase.rpc("save_day", { day, entries });
  if (saved.error) throw saved.error;
  return readAssessments(saved.data as AssessmentRow[], journal);
}

async function loadHistoryFile(): Promise<string> {
  // Reviews first: a precept added in between is then only listed without reviews.
  const assessments = await loadAssessments(FIRST_DAY, LAST_DAY);
  return exportHistory(await readVersions(await loadVersionRows(), openedJournal()), assessments);
}

/**
 * Rewrites the whole journal for another key, or readable again for null. All of it is saved or none
 * of it, and nothing is if any of it changed meanwhile.
 */
export async function setJournalLock(next: Journal | null, current: string | null): Promise<void> {
  const journal = openedJournal();
  const versionRows = await loadVersionRows();
  const reviewRows = await loadAssessmentRows(FIRST_DAY, LAST_DAY);
  const [versions, reviews] = await Promise.all([
    readVersions(versionRows, journal),
    readAssessments(reviewRows, journal),
  ]);
  const precepts = await Promise.all(
    versions.map(async ({ id, preceptId, title, boundary }, i) => {
      const text = { title, boundary };
      const row = { version_id: id, expected_updated_at: versionRows[i]?.updated_at };
      if (!next) return { ...row, ...text };
      const place = { userId: next.userId, preceptId };
      const locked = await lockPrecept(next.key, place, text);
      check(text, await unlockPrecept(next.key, place, locked));
      return { ...row, locked };
    }),
  );
  const assessments = await Promise.all(
    reviews.map(async ({ versionId, date, status, observation }, i) => {
      const text = { status, observation };
      const row = { version_id: versionId, date, expected_updated_at: reviewRows[i]?.updated_at };
      if (!next) return { ...row, ...text };
      const place = { userId: next.userId, preceptId: preceptOf(versionId), date };
      const locked = await lockReview(next.key, place, text);
      check(text, await unlockReview(next.key, place, locked));
      return { ...row, locked };
    }),
  );
  // Before saving, so that a page closed at the wrong moment still has the key it needs.
  if (next) await rememberJournal(next);
  const { error } = await supabase.rpc("set_journal_lock", {
    lock: next?.lock ?? null,
    expected_lock: current,
    precepts,
    reviews: assessments,
  });
  if (error) {
    if (next) await restore(journal);
    throw error;
  }
  if (!next) await forgetJournal();
}

/** Nothing readable is replaced until its locked text has been opened again. */
function check(before: object, after: object): void {
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("lock_check_failed");
}

const restore = (journal: Journal | null) => (journal ? rememberJournal(journal) : forgetJournal());

/**
 * Adds a journal kept on this device to the account, all of it or none of it. It is locked first if
 * the account's is. Sending the same one twice is safe.
 */
export async function addDeviceJournal(device: DeviceJournal): Promise<void> {
  const rows = await loadVersionRows();
  const journal = openedJournal();
  const { precepts, reviews } = planMove(device, {
    versions: await readVersions(rows, journal),
    assessments: await loadAssessments(FIRST_DAY, LAST_DAY),
  });
  const preceptFor = new Map([
    ...rows.map((row) => [row.id, row.precept_id] as const),
    ...precepts.map((v) => [v.id, v.preceptId] as const),
  ]);
  const { error } = await supabase.rpc("add_device_journal", {
    lock: journal?.lock ?? null,
    precepts: await Promise.all(
      precepts.map(async ({ id, preceptId, title, boundary, effectiveFrom, retiredOn }) => ({
        precept_id: preceptId,
        version_id: id,
        effective_from: effectiveFrom,
        retired_on: retiredOn,
        ...(journal
          ? {
              locked: await lockPrecept(
                journal.key,
                { userId: journal.userId, preceptId },
                { title, boundary },
              ),
            }
          : { title, boundary }),
      })),
    ),
    reviews: await Promise.all(
      reviews.map(async ({ versionId, date, status, observation }) => {
        const preceptId = preceptFor.get(versionId);
        if (!preceptId) throw new Error("stale");
        const place = journal && { userId: journal.userId, preceptId, date };
        return {
          version_id: versionId,
          date,
          ...(place
            ? { locked: await lockReview(journal.key, place, { status, observation }) }
            : { status, observation }),
        };
      }),
    ),
  });
  if (error) throw error;
}

/** Deletes every precept, review and setting the user has. Their sign-in stays. */
async function eraseMyData(): Promise<void> {
  const { error } = await supabase.rpc("erase_my_data");
  if (error) throw error;
}

/** Deletes the account itself, with everything in it. */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
}

export async function loadTimeZones(): Promise<string[]> {
  const zones = await supabase.rpc("time_zones");
  if (zones.error) throw zones.error;
  return zones.data as string[];
}

/** The journal of a signed-in person. */
export const accountStore = (userId: string): JournalStore => ({
  loadAssessments,
  saveDay,
  loadHistoryFile,
  saveTimeZone: (timeZone) => saveTimeZone(userId, timeZone),
  changePrecepts,
  reorderPrecepts,
  erase: async () => {
    await eraseMyData();
    await forgetJournal();
  },
});
