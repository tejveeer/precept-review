import {
  changeDevicePrecepts,
  emptyDeviceJournal,
  exportHistory,
  readDeviceJournal,
  reorderDevicePrecepts,
  saveDeviceDay,
  todayIn,
  type DeviceJournal,
} from "@precept-review/core";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppError } from "./errors";
import type { JournalStore } from "./journal-store";

/**
 * The journal of someone who hasn't signed in. It is kept in the browser's own storage, or the
 * phone's, and never sent anywhere. The rules are in packages/core/src/device-journal.ts.
 */

/** The landing page looks for this name too, to open the app for people who have a journal here. */
const KEY = "precepts-journal";
/** Stands in for the account's id, to name what is kept on this device. */
export const DEVICE_USER = "device";

/** Null when there is none, or nothing in it yet. */
export async function loadDeviceJournal(): Promise<DeviceJournal | null> {
  // A browser that blocks storage can't have one.
  const text = await AsyncStorage.getItem(KEY).catch(() => null);
  const journal = text === null ? null : readDeviceJournal(text);
  return journal?.versions.length ? journal : null;
}

async function save(journal: DeviceJournal): Promise<DeviceJournal> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(journal));
  } catch {
    throw new AppError(
      "This device couldn’t save it. Its storage may be full or turned off. Signing in keeps your journal in an account instead.",
    );
  }
  return journal;
}

/** Always starts from what is stored now, which another window may have changed. */
async function change(work: (journal: DeviceJournal) => DeviceJournal): Promise<DeviceJournal> {
  const text = await AsyncStorage.getItem(KEY);
  // Erased, or moved to an account, in another window.
  if (text === null) throw new Error("stale");
  return save(work(readDeviceJournal(text)));
}

const read = async (): Promise<DeviceJournal> =>
  (await loadDeviceJournal()) ?? emptyDeviceJournal("UTC");

export const eraseDeviceJournal = () => AsyncStorage.removeItem(KEY);

export const deviceStore: JournalStore = {
  loadAssessments: async (from, to) =>
    (await read()).assessments.filter(({ date }) => date >= from && date <= to),
  saveDay: async (day, entries) => {
    const { assessments } = await change((journal) =>
      saveDeviceDay(journal, day, entries, todayIn(journal.timeZone)),
    );
    return assessments.filter(({ date }) => date === day);
  },
  loadHistoryFile: async () => {
    const { versions, assessments } = await read();
    return exportHistory(versions, assessments);
  },
  // The first thing the first run saves, so it also makes the journal.
  saveTimeZone: async (timeZone) => {
    const text = await AsyncStorage.getItem(KEY).catch(() => null);
    await save(
      text === null ? emptyDeviceJournal(timeZone) : { ...readDeviceJournal(text), timeZone },
    );
  },
  changePrecepts: async (operations, versions) => {
    await change((journal) => changeDevicePrecepts(journal, operations, versions, newId));
  },
  reorderPrecepts: async (preceptIds) => {
    await change((journal) => reorderDevicePrecepts(journal, preceptIds));
  },
  erase: eraseDeviceJournal,
};

/** A random UUID, which the account keeps if the journal moves there. */
function newId(): string {
  const { crypto } = globalThis as { crypto?: Partial<Crypto> };
  if (crypto?.randomUUID) return crypto.randomUUID();
  // Phones' own apps may have none.
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (digit) =>
    (Number(digit) ^ ((Math.random() * 16) >> (Number(digit) / 4))).toString(16),
  );
}
