import { randomUUID } from "node:crypto";
import { addDays } from "@precept-review/core";
import {
  lockPrecept,
  lockReview,
  openJournal,
  unlockPrecept,
  unlockReview,
} from "@precept-review/core/journal-lock";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addPrecept, callChange, callSave, entry, today } from "./api";
import { as, createUser, errorFrom, owner, pool } from "./database";

const SECRET = "Only for me";
// The database can't tell what is inside, so most tests use text that only looks locked.
const fake = (text: string) => `v1.AAAA.${Buffer.from(text).toString("base64")}`;

interface VersionRow extends Record<string, unknown> {
  id: string;
  precept_id: string;
  title: string | null;
  boundary: string | null;
  locked: string | null;
  updated_at: string;
}
interface ReviewRow extends Record<string, unknown> {
  version_id: string;
  date: string;
  status: string | null;
  observation: string | null;
  locked: string | null;
  updated_at: string;
}

// Text, because JavaScript's own dates drop the last digits of a time.
const read = (user: string) =>
  as(user, async (q) => ({
    versions: await q<VersionRow>(
      "select id, precept_id, title, boundary, locked, updated_at::text from public.precept_versions order by created_at",
    ),
    reviews: await q<ReviewRow>(
      "select version_id, date, status, observation, locked, updated_at::text from public.assessments order by date",
    ),
  }));

const setLock = (
  user: string,
  lock: string | null,
  expected: string | null,
  precepts: unknown,
  reviews: unknown,
) =>
  as(user, (q) =>
    q("select public.set_journal_lock($1, $2, $3, $4)", [
      lock,
      expected,
      JSON.stringify(precepts),
      JSON.stringify(reviews),
    ]),
  );

const saveLocked = (user: string, lock: string | null, day: string, entries: unknown) =>
  as(user, (q) =>
    q("select * from public.save_locked_day($1, $2, $3)", [day, lock, JSON.stringify(entries)]),
  );

const changeLocked = (user: string, lock: string | null, operations: unknown) =>
  as(user, (q) =>
    q("select * from public.change_locked_precepts($1, $2)", [lock, JSON.stringify(operations)]),
  );

const lockedRows = ({ versions, reviews }: Awaited<ReturnType<typeof read>>, mark = "") =>
  [
    versions.map((v) => ({
      version_id: v.id,
      locked: fake(`${mark}${v.id}`),
      expected_updated_at: v.updated_at,
    })),
    reviews.map((r) => ({
      version_id: r.version_id,
      date: r.date,
      locked: fake(`${mark}${r.version_id}${r.date}`),
      expected_updated_at: r.updated_at,
    })),
  ] as const;

/** Locks everything a user has, and returns the lock. */
async function lockAll(user: string, expected: string | null = null): Promise<string> {
  const lock = randomUUID();
  await setLock(user, lock, expected, ...lockedRows(await read(user), lock));
  return lock;
}

let user: string;
let version: string;
beforeEach(async () => {
  user = await createUser();
  version = (await addPrecept(user, SECRET, addDays(today(), -1))).id;
  await callSave(user, today(), [entry(version, "breached", SECRET)]);
});
afterAll(() => pool.end());

describe("locking a journal", () => {
  it("replaces everything readable, and gives it back with the key alone", async () => {
    const before = await read(user);
    const key = await openJournal("a river in the evening", user);
    const [v] = before.versions;
    const [r] = before.reviews;
    if (!v || !r) throw new Error("Nothing saved");
    const place = { userId: user, preceptId: v.precept_id };
    const lock = randomUUID();
    await setLock(
      user,
      lock,
      null,
      [
        {
          version_id: v.id,
          locked: await lockPrecept(key, place, { title: SECRET, boundary: null }),
          expected_updated_at: v.updated_at,
        },
      ],
      [
        {
          version_id: v.id,
          date: r.date,
          locked: await lockReview(
            key,
            { ...place, date: r.date },
            { status: "breached", observation: SECRET },
          ),
          expected_updated_at: r.updated_at,
        },
      ],
    );

    const stored = await Promise.all(
      ["profiles", "precepts", "precept_versions", "assessments"].map((t) =>
        owner(`select * from public.${t} where user_id = $1`, [user]),
      ),
    );
    expect(JSON.stringify(stored)).not.toMatch(/Only for me|breached/);

    const after = await read(user);
    expect(await unlockPrecept(key, place, after.versions[0]?.locked ?? "")).toEqual({
      title: SECRET,
      boundary: null,
    });
    const opened = await unlockReview(
      key,
      { ...place, date: r.date },
      after.reviews[0]?.locked ?? "",
    );
    expect(opened).toEqual({ status: "breached", observation: SECRET });

    // And back to readable.
    await setLock(
      user,
      null,
      lock,
      [{ version_id: v.id, title: SECRET, expected_updated_at: after.versions[0]?.updated_at }],
      [
        {
          version_id: v.id,
          date: r.date,
          ...opened,
          expected_updated_at: after.reviews[0]?.updated_at,
        },
      ],
    );
    const text = ({ versions, reviews }: typeof before) =>
      [...versions, ...reviews].map((row) => ({ ...row, updated_at: null }));
    expect(text(await read(user))).toEqual(text(before));
  });

  it("does nothing unless every row is there, unchanged and in one form", async () => {
    const before = await read(user);
    const [precepts, reviews] = lockedRows(before);
    const lock = randomUUID();
    const attempt = async (p: unknown, r: unknown, from: string | null = null) =>
      (await errorFrom(setLock(user, lock, from, p, r))).message;

    expect(await attempt(precepts, [])).toBe("stale");
    expect(await attempt([], reviews)).toBe("stale");
    expect(await attempt(precepts, reviews, randomUUID())).toBe("lock_changed");
    // Readable text next to the locked text, or in place of it.
    expect(
      await attempt(
        precepts.map((p) => ({ ...p, title: SECRET })),
        reviews,
      ),
    ).toBe("journal_locked");
    expect(await attempt(precepts, [{ ...reviews[0], locked: null, status: "stable" }])).toBe(
      "journal_locked",
    );
    expect(await attempt([{ ...precepts[0], locked: SECRET }], reviews)).toMatch(
      /precept_versions_locked/,
    );
    expect(await read(user)).toEqual(before);

    // A review changed on another device after this one read it.
    await callSave(user, today(), [
      { ...entry(version), expected_status: "breached", expected_observation: SECRET },
    ]);
    expect(await attempt(precepts, reviews)).toBe("stale");
  });

  it("takes a new key, after which devices with the old one can't save", async () => {
    const first = await lockAll(user);
    const second = await lockAll(user, first);
    const { reviews } = await read(user);
    const change = {
      version_id: version,
      locked: fake("new"),
      expected_locked: reviews[0]?.locked,
    };
    for (const old of [first, null]) {
      const errors = [
        await errorFrom(saveLocked(user, old, today(), [change])),
        await errorFrom(changeLocked(user, old, [])),
      ];
      expect(errors.map((e) => e.message)).toEqual(["lock_changed", "lock_changed"]);
    }
    expect(await saveLocked(user, second, today(), [change])).toMatchObject([
      { locked: fake("new"), status: null },
    ]);
  });

  it("refuses readable text while locked, and locked text while readable", async () => {
    const text = { type: "create", title: "B", effective_from: today() };
    expect(
      (await errorFrom(changeLocked(user, randomUUID(), [{ ...text, locked: fake("B") }]))).message,
    ).toBe("lock_changed");
    const direct = (sql: string) => errorFrom(as(user, (q) => q(sql)));
    expect(
      (
        await direct(`update public.assessments set locked = '${fake("x")}', status = null,
        observation = null`)
      ).message,
    ).toBe("journal_not_locked");

    await lockAll(user);
    const day = addDays(today(), -1);
    expect((await errorFrom(callSave(user, day, [entry(version)]))).message).toBe("journal_locked");
    expect((await errorFrom(callSave(user, today(), [entry(version)]))).message).toBe(
      "journal_locked",
    );
    expect((await errorFrom(callChange(user, [text]))).message).toBe("journal_locked");
    expect(
      (await direct("update public.assessments set locked = null, status = 'stable'")).message,
    ).toBe("journal_locked");
  });

  it("can be erased and started again, readable", async () => {
    await lockAll(user);
    await as(user, (q) => q("select public.erase_my_data()"));
    await as(user, (q) => q("insert into public.profiles (timezone) values ('UTC')"));
    await addPrecept(user, "New");
    expect((await read(user)).versions).toMatchObject([{ title: "New", locked: null }]);
  });
});

describe("a locked journal", () => {
  let lock: string;
  beforeEach(async () => {
    lock = await lockAll(user);
  });
  const message = async (work: Promise<unknown>) => (await errorFrom(work)).message;

  it("saves days, and notices changes made elsewhere", async () => {
    const yesterday = addDays(today(), -1);
    const save = (day: string, locked: string | null, expected_locked: string | null = null) =>
      saveLocked(user, lock, day, [{ version_id: version, locked, expected_locked }]);
    expect(await save(yesterday, fake("a"))).toHaveLength(1);
    expect(await save(yesterday, fake("b"), fake("a"))).toMatchObject([{ locked: fake("b") }]);
    expect(await errorFrom(save(yesterday, fake("c"), fake("a")))).toMatchObject({
      message: "changed_elsewhere",
      detail: { version_ids: [version] },
    });
    expect(await message(save(yesterday, null, fake("b")))).toBe("invalid_request");
    expect(await message(save(addDays(today(), 1), fake("a")))).toBe("future_day");
    expect(await message(save(addDays(today(), -2), fake("a")))).toBe("not_in_effect");
  });

  it("adds, rewords, removes and restores precepts", async () => {
    const preceptId = randomUUID();
    const create = {
      type: "create",
      precept_id: preceptId,
      locked: fake("B"),
      effective_from: addDays(today(), -1),
    };
    await changeLocked(user, lock, [create]);
    const added = (await read(user)).versions.find((v) => v.precept_id === preceptId);
    const seen = { locked: fake("B"), effective_from: create.effective_from, retired_on: null };
    const op = (type: string, more: object, expected: object = seen) =>
      changeLocked(user, lock, [{ type, version_id: added?.id, expected, ...more }]);

    await op("update", { locked: fake("C") });
    expect(await message(op("update", { locked: fake("D") }))).toBe("stale");
    const reworded = { ...seen, locked: fake("C") };
    expect(await message(op("update", {}, reworded))).toBe("invalid_request");
    await op("retire", { retired_on: today() }, reworded);
    await op("restore", { locked: fake("E") }, { ...reworded, retired_on: today() });
    expect((await read(user)).versions).toHaveLength(2);

    // The first precept was reviewed today, so its last day can't be yesterday.
    const first = (await read(user)).versions[0];
    const expected = { ...seen, locked: first?.locked };
    expect(
      await message(
        changeLocked(user, lock, [
          { type: "retire", version_id: version, retired_on: today(), expected },
        ]),
      ),
    ).toBe("stale");
    await as(user, (q) =>
      q("select public.reorder_precepts($1)", [[preceptId, first?.precept_id]]),
    );
  });

  it("can't be read, changed, unlocked or linked to by anyone else", async () => {
    const before = await read(user);
    const ben = await createUser();
    const benLock = await lockAll(ben);
    expect(await read(ben)).toEqual({ versions: [], reviews: [] });
    const [precepts, reviews] = lockedRows(before, "ben");
    const [mine] = before.versions;
    const calls = [
      setLock(ben, randomUUID(), benLock, precepts, []),
      saveLocked(ben, lock, today(), []),
      saveLocked(ben, benLock, today(), [
        { version_id: version, locked: fake("x"), expected_locked: before.reviews[0]?.locked },
      ]),
      changeLocked(ben, benLock, [
        { type: "update", version_id: version, locked: fake("x"), expected: mine },
      ]),
      changeLocked(ben, benLock, [
        {
          type: "create",
          precept_id: mine?.precept_id,
          locked: fake("x"),
          effective_from: today(),
        },
      ]),
    ];
    const results = await Promise.allSettled(calls);
    // Rows that aren't theirs are never counted or touched.
    expect(results.slice(1).map((r) => r.status)).toEqual(Array(4).fill("rejected"));
    expect(reviews).toHaveLength(1);
    expect(await read(user)).toEqual(before);
    const [profile] = await owner("select journal_lock from public.profiles where user_id = $1", [
      user,
    ]);
    expect(profile).toEqual({ journal_lock: lock });
  });
});
