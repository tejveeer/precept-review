/**
 * Locks what people write in their journal, on their own device, before it is saved. The server gets
 * only the locked text. It never gets the journal key, not even a locked copy.
 *
 * This is all of it, in one file, so that anyone can check it:
 *
 * 1. A journal key is six random words, made on the device (`makeJournalKey`).
 * 2. PBKDF2-SHA-256 turns the words into an AES-256 key (`openJournal`). The browser lets the app use
 *    that key but never read it back.
 * 3. AES-256-GCM locks each precept and each review (`lockPrecept`, `lockReview`).
 *
 * The cryptography itself is the browser's own Web Crypto. Not covered: the server still sees whose
 * entry it is, its precept's id, its date and its rough size, and could return an older copy of an
 * entry in place of a newer one.
 *
 * Journals depend on every detail here. To change any, add a new version beside this one.
 */
import type { PlainDate } from "./dates";
import { JOURNAL_WORDS } from "./journal-words";
import { STATUSES, type Status } from "./model";

const VERSION = "v1";
const WORDS_IN_KEY = 6;
/** What OWASP recommends for PBKDF2-SHA-256. */
const ROUNDS = 600_000;
/** AES-GCM's own size for the random start of each lock. */
const NONCE_BYTES = 12;
/** Locked text comes only in these sizes, so its length says little about what was written. */
const SIZES = [256, 1024, 4096, 16_384];

/** Whose precept it is. Locked text opens only in the place it was locked for. */
export interface PreceptPlace {
  userId: string;
  preceptId: string;
}
export interface ReviewPlace extends PreceptPlace {
  date: PlainDate;
}

export interface PreceptText {
  title: string;
  boundary: string | null;
}
export interface ReviewText {
  status: Status;
  observation: string | null;
}

/** The key is wrong, or the locked text was changed, moved or damaged. */
export class CannotUnlock extends Error {
  override name = "CannotUnlock";
}

/** Six words, each equally likely: about 77 bits, too many to guess. */
export function makeJournalKey(): string {
  const words: string[] = [];
  // Numbers past the last whole multiple are drawn again. Otherwise some words would be likelier.
  const fair = 65_536 - (65_536 % JOURNAL_WORDS.length);
  while (words.length < WORDS_IN_KEY) {
    const [drawn = fair] = crypto.getRandomValues(new Uint16Array(1));
    const word = drawn < fair ? JOURNAL_WORDS[drawn % JOURNAL_WORDS.length] : undefined;
    if (word) words.push(word);
  }
  return words.join(" ");
}

/** The journal key someone typed, however they spaced or capitalised it. Null if it can't be one. */
export function readJournalKey(typed: string): string | null {
  const words = typed.trim().toLowerCase().split(/\s+/);
  const known = words.every((word) => JOURNAL_WORDS.includes(word));
  return known && words.length === WORDS_IN_KEY ? words.join(" ") : null;
}

/** Turns a journal key into what locks and unlocks one person's journal. Slow on purpose. */
export async function openJournal(journalKey: string, userId: string): Promise<CryptoKey> {
  const words = await crypto.subtle.importKey("raw", bytes(journalKey), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      // Different for everyone, so guesses at one journal are no use for another.
      salt: bytes(`precepts journal ${VERSION} ${userId}`),
      iterations: ROUNDS,
    },
    words,
    { name: "AES-GCM", length: 256 },
    false, // Can't be read back, not even by this app.
    ["encrypt", "decrypt"],
  );
}

export const lockPrecept = (
  key: CryptoKey,
  place: PreceptPlace,
  { title, boundary }: PreceptText,
): Promise<string> => lock(key, preceptLabel(place), { title, boundary });

export async function unlockPrecept(
  key: CryptoKey,
  place: PreceptPlace,
  locked: string,
): Promise<PreceptText> {
  const { title, boundary } = await unlock(key, preceptLabel(place), locked);
  if (typeof title !== "string" || !isTextOrNull(boundary)) throw new CannotUnlock();
  return { title, boundary };
}

export const lockReview = (
  key: CryptoKey,
  place: ReviewPlace,
  { status, observation }: ReviewText,
): Promise<string> => lock(key, reviewLabel(place), { status, observation });

export async function unlockReview(
  key: CryptoKey,
  place: ReviewPlace,
  locked: string,
): Promise<ReviewText> {
  const { status, observation } = await unlock(key, reviewLabel(place), locked);
  const known = STATUSES.find((s) => s === status);
  // Never guess a status.
  if (!known || !isTextOrNull(observation)) throw new CannotUnlock();
  return { status: known, observation };
}

const preceptLabel = ({ userId, preceptId }: PreceptPlace) =>
  bytes(JSON.stringify([VERSION, "precept", userId, preceptId]));

const reviewLabel = ({ userId, preceptId, date }: ReviewPlace) =>
  bytes(JSON.stringify([VERSION, "review", userId, preceptId, date]));

async function lock(
  key: CryptoKey,
  label: Uint8Array<ArrayBuffer>,
  content: PreceptText | ReviewText,
): Promise<string> {
  const text = bytes(JSON.stringify(content));
  const size = SIZES.find((s) => s >= text.length);
  if (size === undefined) throw new RangeError("Too long to lock");
  // Spaces after JSON mean nothing, so they fill the rest.
  const padded = new Uint8Array(size).fill(0x20);
  padded.set(text);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const locked = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: label },
    key,
    padded,
  );
  return `${VERSION}.${toBase64(nonce)}.${toBase64(new Uint8Array(locked))}`;
}

async function unlock(
  key: CryptoKey,
  label: Uint8Array<ArrayBuffer>,
  locked: string,
): Promise<Record<string, unknown>> {
  const [version, nonce, text, ...rest] = locked.split(".");
  if (version !== VERSION || !nonce || !text || rest.length > 0) throw new CannotUnlock();
  try {
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(nonce), additionalData: label },
      key,
      fromBase64(text),
    );
    return JSON.parse(new TextDecoder().decode(opened)) as Record<string, unknown>;
  } catch {
    // The reason is left out: it is the same to the person, and must not carry what they wrote.
    throw new CannotUnlock();
  }
}

const isTextOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

const bytes = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

const toBase64 = (data: Uint8Array): string =>
  btoa(Array.from(data, (byte) => String.fromCharCode(byte)).join(""));

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
