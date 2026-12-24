import { openJournal } from "@precept-review/core/journal-lock";

/**
 * The opened journal key, on this device only. What the person typed is never kept, and the browser
 * lets the app use the opened key but not read it. See packages/core/src/journal-lock.ts.
 */
export interface Journal {
  userId: string;
  /** Which lock this key belongs to. A new key gets a new one. */
  lock: string;
  key: CryptoKey;
}

/** Older browsers, and phones until the Android app has its own cryptography, can't lock. */
export const CAN_LOCK =
  typeof indexedDB !== "undefined" &&
  (globalThis.crypto as Crypto | undefined)?.subtle !== undefined;

let opened: Journal | null = null;

/** The journal key in use, or null while the journal is readable. */
export const openedJournal = (): Journal | null => opened;

export async function openWith(
  journalKey: string,
  userId: string,
  lock: string = crypto.randomUUID(),
): Promise<Journal> {
  return { userId, lock, key: await openJournal(journalKey, userId) };
}

/** Finds the key for a lock, if this device has it. */
export async function recallJournal(userId: string, lock: string | null): Promise<Journal | null> {
  const fits = (one: Journal | null | undefined) =>
    one && one.userId === userId && one.lock === lock ? one : null;
  if (lock === null) opened = null;
  else opened = fits(opened) ?? fits(await stored().catch(() => null));
  return opened;
}

/** Keeps a key until sign-out. If the browser won't store it, it lasts until the page closes. */
export async function rememberJournal(journal: Journal): Promise<void> {
  opened = journal;
  await inStore("readwrite", (store) => store.put(journal, "journal")).catch(() => undefined);
}

export async function forgetJournal(): Promise<void> {
  opened = null;
  if (CAN_LOCK)
    await inStore("readwrite", (store) => store.delete("journal")).catch(() => undefined);
}

const stored = () =>
  inStore("readonly", (store) => store.get("journal") as IDBRequest<Journal | undefined>);

async function inStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const opening = indexedDB.open("precepts", 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore("keys");
  };
  const database = await finished(opening);
  try {
    const transaction = database.transaction("keys", mode);
    const result = await finished(work(transaction.objectStore("keys")));
    return result;
  } finally {
    database.close();
  }
}

const finished = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("Storage failed"));
    };
  });
