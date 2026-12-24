import { isFutureDay, type PlainDate } from "./dates";
import { textOrNull, type Assessment, type PreceptVersion } from "./model";
import { appliesOn, currentPreceptIds, inOrder, isCancelled, isOrderCurrent } from "./precepts";
import type { PreceptOperation } from "./changes";
import type { saveDayEntries } from "./requests";

/**
 * A journal kept only on the person's device, for as long as they haven't signed in. The rules are
 * the ones the database keeps for accounts, and so are the names of what can go wrong.
 */
export interface DeviceJournal {
  /** Lets a later app tell what an older one wrote. */
  format: 1;
  timeZone: string;
  versions: readonly PreceptVersion[];
  assessments: readonly Assessment[];
}

export const emptyDeviceJournal = (timeZone: string): DeviceJournal => ({
  format: 1,
  timeZone,
  versions: [],
  assessments: [],
});

/** Reads what was stored. Anything else fails, so that it is never taken for an empty journal. */
export function readDeviceJournal(text: string): DeviceJournal {
  const journal = JSON.parse(text) as Partial<DeviceJournal> | null;
  if (
    journal?.format !== 1 ||
    typeof journal.timeZone !== "string" ||
    !Array.isArray(journal.versions) ||
    !Array.isArray(journal.assessments)
  )
    throw new Error("journal_unreadable");
  return journal as DeviceJournal;
}

const fail = (code: string): never => {
  throw new Error(code);
};

const sameVersion = (a: PreceptVersion, b: PreceptVersion): boolean =>
  a.title === b.title &&
  a.boundary === b.boundary &&
  a.effectiveFrom === b.effectiveFrom &&
  a.retiredOn === b.retiredOn;

const titleKey = (title: string): string => title.trim().toLowerCase();

/** As the database's `change_precepts`. `seen` is what the plan was made from. */
export function changeDevicePrecepts(
  journal: DeviceJournal,
  operations: readonly PreceptOperation[],
  seen: readonly PreceptVersion[],
  newId: () => string,
): DeviceJournal {
  const versions = [...journal.versions];
  for (const op of operations) {
    if (op.type === "create") {
      versions.push({
        id: newId(),
        preceptId: newId(),
        position: Math.max(0, ...versions.map((v) => v.position)) + 1,
        title: op.title,
        boundary: op.boundary,
        effectiveFrom: op.effectiveFrom,
        retiredOn: null,
      });
      continue;
    }
    const at = versions.findIndex((v) => v.id === op.versionId);
    const now = versions[at];
    const before = seen.find((v) => v.id === op.versionId);
    // Changed in another window since.
    if (!now || !before || !sameVersion(now, before)) return fail("stale");
    if (op.type === "retire") {
      const { retiredOn } = op;
      if (journal.assessments.some((a) => a.versionId === now.id && a.date >= retiredOn))
        return fail("stale");
      versions[at] = { ...now, retiredOn };
    } else versions[at] = { ...now, title: op.title, boundary: op.boundary, retiredOn: null };
  }
  const titles = versions.filter((v) => v.retiredOn === null).map((v) => titleKey(v.title));
  if (new Set(titles).size < titles.length) return fail("title_taken");
  return { ...journal, versions };
}

/** As the database's `reorder_precepts`. */
export function reorderDevicePrecepts(
  journal: DeviceJournal,
  preceptIds: readonly string[],
): DeviceJournal {
  if (!isOrderCurrent(preceptIds, currentPreceptIds(journal.versions))) return fail("stale");
  return {
    ...journal,
    versions: journal.versions.map((v) => {
      const place = preceptIds.indexOf(v.preceptId);
      return place < 0 ? v : { ...v, position: place + 1 };
    }),
  };
}

/** As the database's `save_day`. */
export function saveDeviceDay(
  journal: DeviceJournal,
  day: PlainDate,
  entries: ReturnType<typeof saveDayEntries>,
  today: PlainDate,
): DeviceJournal {
  if (isFutureDay(day, today)) return fail("future_day");
  const assessments = [...journal.assessments];
  for (const entry of entries) {
    const version = journal.versions.find((v) => v.id === entry.version_id);
    if (!version) return fail("stale");
    const at = assessments.findIndex((a) => a.versionId === version.id && a.date === day);
    const saved = assessments[at];
    if (
      (saved?.status ?? null) !== entry.expected_status ||
      (saved?.observation ?? null) !== textOrNull(entry.expected_observation)
    )
      return fail("changed_elsewhere");
    const next: Assessment = {
      versionId: version.id,
      date: day,
      status: entry.status,
      observation: textOrNull(entry.observation),
    };
    if (saved) assessments[at] = next;
    else if (appliesOn(version, day)) assessments.push(next);
    else return fail("not_in_effect");
  }
  return { ...journal, assessments };
}

export interface MovePlan {
  /** Precepts the account doesn't have yet, in the person's order. */
  precepts: PreceptVersion[];
  /** Reviews the account doesn't have yet, each under a precept it has or will have. */
  reviews: Assessment[];
}

/**
 * What to add to an account so that it also holds what is on this device. Nothing in the account is
 * replaced: a precept with the same title is the same precept, in the account's wording, and a day
 * already reviewed there keeps that review.
 */
export function planMove(
  device: Pick<DeviceJournal, "versions" | "assessments">,
  account: Pick<DeviceJournal, "versions" | "assessments">,
): MovePlan {
  const there = new Map(
    account.versions.filter((v) => v.retiredOn === null).map((v) => [titleKey(v.title), v.id]),
  );
  const known = new Set(account.versions.map((v) => v.id));
  const reviewed = new Set(account.assessments.map((a) => `${a.versionId} ${a.date}`));
  const precepts: PreceptVersion[] = [];
  const target = new Map<string, string>();
  for (const version of inOrder(device.versions)) {
    if (isCancelled(version)) continue;
    // Removed ones come along as they are, since more than one can have had the same title.
    const match = version.retiredOn === null ? there.get(titleKey(version.title)) : undefined;
    target.set(version.id, match ?? version.id);
    if (!match && !known.has(version.id)) precepts.push(version);
  }
  const reviews = device.assessments.flatMap((review): Assessment[] => {
    const versionId = target.get(review.versionId);
    if (!versionId || reviewed.has(`${versionId} ${review.date}`)) return [];
    return [{ ...review, versionId }];
  });
  return { precepts, reviews };
}

/** How many days have a review, to say what a journal holds. */
export const daysReviewed = (assessments: readonly Pick<Assessment, "date">[]): number =>
  new Set(assessments.map((a) => a.date)).size;
