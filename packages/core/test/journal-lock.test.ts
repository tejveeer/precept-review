import { beforeAll, describe, expect, it } from "vitest";
import { LIMITS } from "../src";
import {
  CannotUnlock,
  journalKeyProblem,
  lockPrecept,
  lockReview,
  openJournal,
  unlockPrecept,
  unlockReview,
  type ReviewText,
} from "../src/journal-lock";

const JOURNAL_KEY = "acid blimp crux dodge ebony fable";
const userId = "11111111-1111-4111-8111-111111111111";
const preceptId = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const place = { userId, preceptId, date: "2026-03-02" };
const review: ReviewText = { status: "fragile", observation: "Said “fine” — wasn’t 🙏" };

let key: CryptoKey;
beforeAll(async () => {
  key = await openJournal(JOURNAL_KEY, userId);
});

describe("journal keys", () => {
  it("open the same journal however spaces and accents are typed", async () => {
    const locked = await lockReview(await openJournal("Café by the river", userId), place, review);
    const again = await openJournal("  Cafe\u0301 by the river\n", userId);
    expect(await unlockReview(again, place, locked)).toEqual(review);
    const capitals = await openJournal("café by the river", userId);
    await expect(unlockReview(capitals, place, locked)).rejects.toThrow(CannotUnlock);
  });

  it("are refused when new and too easy to guess", () => {
    expect(journalKeyProblem("")).toBe("too_short");
    expect(journalKeyProblem("  eleven char  ")).toBe("too_short");
    expect(journalKeyProblem("Aaaaaaaaaaaaaaa")).toBe("too_simple");
    expect(journalKeyProblem("121212121212")).toBe("too_simple");
    expect(journalKeyProblem(JOURNAL_KEY)).toBeNull();
  });

  it("can't be read back once open", async () => {
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });
});

describe("locking", () => {
  it("gives back what was locked", async () => {
    const precept = { title: "No lying", boundary: null };
    expect(await unlockPrecept(key, place, await lockPrecept(key, place, precept))).toEqual(
      precept,
    );
    expect(await unlockReview(key, place, await lockReview(key, place, review))).toEqual(review);
  });

  // Made by another program, Python's cryptography library. If these stop opening, so do the
  // journals people already have.
  it("opens what was locked elsewhere in the same way", async () => {
    const precept = await unlockPrecept(
      key,
      place,
      "v1.AAECAwQFBgcICQoL.cFLEeUq7lcPrHWNhxg4LpqcNkn9YhvmIEWwAOqI/MZJSYoX8sGojtfW+GGakfhZcQPzrXoIqwLlHhmWOap8imYaxBDuqgf2kzTaRYeLTHJVyx0kMJtxZ5NrtaZ/ZzgMKSHoQwoW6pCw1X8tMr076XkSB+bGIp20TYIBEv+LJlnqczCFxwBeAw9zKOFQmrMEJBii9gaf1Wdleublf7eduILWiIA/FUqWg0bhBKjjbLCt1I5m1Y+pDNEyR1sHUpCGKi0Qa8n//dzIPFReAY19iyIoK+/PYEX3sVJk+Jk1dMZm+U3PqWGwqjKVJuL/b7LvGcqNosHXp87VdkbNCZBDSKDAKzazGksry/oknG8JRXCA=",
    );
    expect(precept).toEqual({ title: "No lying", boundary: "Including white lies" });
    const opened = await unlockReview(
      key,
      place,
      "v1.DA0ODxAREhMUFRYX.OKCJAmIJOFBOwioe1Wpy2/rVUGL2kcWpZbBm47Act5sNJ15HmhZ6o63B5kqnJA2CDR2EHWkDE1FgsQOFkmtpeyNx17qLKJHPOvCuVYAAoGfZYQYnOO0lo6F3oFE802f6ackaQ8c9O7oy/I6cSfTf01f7fj5ag8unj+g/19Vx+6VQSMWtShTAoxwyRnYEd4MbWDqGooflwygwvBGk769Lp/ptlq8E/mmOcqGyOfdnnDSTkNKAYgvtWMEDLI4aumZKO8B7mjNKZfmvtfmuNc2s9XfgyPUbh/qGa4t1Fo59geDD05WAZLRbGW/w2lxMFxhVr4y8lzS7CF5ct/6KBk+kWwc/ZQLhgH9rG2+uS64DAMY=",
    );
    expect(opened).toEqual(review);
  });

  it("never gives the same text twice, or anything readable", async () => {
    const once = await lockReview(key, place, review);
    expect(await lockReview(key, place, review)).not.toBe(once);
    expect(atob(once.split(".")[2] ?? "")).not.toContain("fragile");
  });

  it("doesn't show the status or a short observation by its length", async () => {
    const lengths = await Promise.all(
      [
        { status: "stable", observation: null } as const,
        { status: "breached", observation: null } as const,
        { status: "fragile", observation: "x".repeat(150) } as const,
      ].map(async (one) => (await lockReview(key, place, one)).length),
    );
    expect(new Set(lengths).size).toBe(1);
  });

  it("has room for the longest text allowed, and refuses more", async () => {
    // Control characters take the most room.
    const longest = { status: "stable", observation: "\u0001".repeat(LIMITS.observation) } as const;
    expect(await unlockReview(key, place, await lockReview(key, place, longest))).toEqual(longest);
    const tooLong = { status: "stable", observation: "x".repeat(20_000) } as const;
    await expect(lockReview(key, place, tooLong)).rejects.toThrow(RangeError);
  });
});

describe("unlocking", () => {
  it("refuses the wrong key, and the same words on another account", async () => {
    const locked = await lockReview(key, place, review);
    const wrong = await openJournal("acid blimp crux dodge ebony gag", userId);
    const elsewhere = await openJournal(JOURNAL_KEY, other);
    await expect(unlockReview(wrong, place, locked)).rejects.toThrow(CannotUnlock);
    await expect(unlockReview(elsewhere, place, locked)).rejects.toThrow(CannotUnlock);
  });

  it("refuses text moved to another account, precept, day or kind", async () => {
    const locked = await lockReview(key, place, review);
    for (const moved of [
      { ...place, userId: other },
      { ...place, preceptId: other },
      { ...place, date: "2026-03-03" },
    ])
      await expect(unlockReview(key, moved, locked)).rejects.toThrow(CannotUnlock);
    await expect(unlockPrecept(key, place, locked)).rejects.toThrow(CannotUnlock);
  });

  it("refuses text that was changed or isn't locked text", async () => {
    const [version, nonce, text] = (await lockReview(key, place, review)).split(".") as [
      string,
      string,
      string,
    ];
    const changed = (text.startsWith("A") ? "B" : "A") + text.slice(1);
    for (const bad of [
      `${version}.${nonce}.${changed}`,
      `v2.${nonce}.${text}`,
      `${version}.${nonce}`,
      `${version}.${nonce}.${text}.`,
      `${version}.${nonce}.not base64!`,
      "Said fine",
      "",
    ])
      await expect(unlockReview(key, place, bad)).rejects.toThrow(CannotUnlock);
  });

  it("never guesses what is missing or unknown", async () => {
    const lockAnyway = (content: object) => lockReview(key, place, content as ReviewText);
    for (const content of [{ observation: null }, { status: "satisfied", observation: null }])
      await expect(unlockReview(key, place, await lockAnyway(content))).rejects.toThrow(
        CannotUnlock,
      );
    const untitled = await lockPrecept(key, place, { boundary: null } as never);
    await expect(unlockPrecept(key, place, untitled)).rejects.toThrow(CannotUnlock);
  });
});
