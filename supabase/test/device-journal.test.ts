import { randomUUID } from "node:crypto";
import { addDays, planMove, type Assessment, type PreceptVersion } from "@precept-review/core";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addPrecept, callSave, entry, loadAssessments, loadVersions, today } from "./api";
import { as, createUser, errorFrom, owner, pool } from "./database";

const ago = (days: number) => addDays(today(), -days);

const precept = (title: string, from: string, retiredOn: string | null = null): PreceptVersion => ({
  id: randomUUID(),
  preceptId: randomUUID(),
  position: 1,
  title,
  boundary: null,
  effectiveFrom: from,
  retiredOn,
});
const review = (version: PreceptVersion, date: string, observation: string | null = null) =>
  ({ versionId: version.id, date, status: "fragile", observation }) satisfies Assessment;

const send = (
  user: string,
  versions: readonly PreceptVersion[],
  reviews: readonly Assessment[],
  lock: string | null = null,
  locked: string | null = null,
) => {
  const text = (words: object) => (locked ? { locked } : words);
  return as(user, (q) =>
    q("select public.add_device_journal($1, $2, $3)", [
      lock,
      JSON.stringify(
        versions.map(({ id, preceptId, title, boundary, effectiveFrom, retiredOn }) => ({
          precept_id: preceptId,
          version_id: id,
          effective_from: effectiveFrom,
          retired_on: retiredOn,
          ...text({ title, boundary }),
        })),
      ),
      JSON.stringify(
        reviews.map(({ versionId, date, status, observation }) => ({
          version_id: versionId,
          date,
          ...text({ status, observation }),
        })),
      ),
    ]),
  );
};
const read = async (user: string) => ({
  versions: await as(user, loadVersions),
  assessments: await as(user, loadAssessments),
});

/** Plans with the shared rules and saves, exactly as the app does. */
async function move(user: string, versions: PreceptVersion[], assessments: Assessment[]) {
  const plan = planMove({ versions, assessments }, await read(user));
  await send(user, plan.precepts, plan.reviews);
}

let user: string;
beforeEach(async () => {
  user = await createUser();
});
afterAll(() => pool.end());

describe("a journal from a device", () => {
  it("arrives whole, with removed precepts, and only once", async () => {
    const kept = precept("Kept", ago(9));
    const removed = precept("Removed", ago(9), ago(3));
    const reviews = [review(kept, ago(8), "Words"), review(removed, ago(4)), review(kept, today())];
    await send(user, [kept, removed], reviews);
    const once = await read(user);
    expect(once.versions).toHaveLength(2);
    expect(once.versions.find((v) => v.id === removed.id)).toMatchObject({
      title: "Removed",
      position: 2,
      retiredOn: ago(3),
    });
    expect(once.assessments).toHaveLength(3);
    expect(once.assessments[0]).toEqual(reviews[0]);
    // As when the answer was lost and the device sends it again.
    await send(user, [kept, removed], reviews);
    expect(await read(user)).toEqual(once);
  });

  it("joins one that is already there, and replaces nothing", async () => {
    const mine = await addPrecept(user, "Shared", ago(1));
    await callSave(user, ago(1), [entry(mine.id, "stable", "First")]);
    const same = precept("shared", ago(5));
    const other = precept("Other", ago(5));
    await move(
      user,
      [same, other],
      [review(same, ago(5)), review(same, ago(1)), review(other, ago(2))],
    );
    const { versions, assessments } = await read(user);
    expect(versions.map((v) => [v.title, v.position, v.effectiveFrom]).sort()).toEqual([
      ["Other", 2, ago(5)],
      ["Shared", 1, ago(5)],
    ]);
    expect(assessments).toHaveLength(3);
    expect(assessments.find((a) => a.date === ago(1))).toMatchObject({
      status: "stable",
      observation: "First",
    });
  });

  it("is refused whole when any of it doesn't fit", async () => {
    const one = precept("One", ago(5));
    const removed = precept("Two", ago(5), ago(3));
    const refused = async (work: Promise<unknown>, code: string) => {
      expect((await errorFrom(work)).message).toBe(code);
      expect(await read(user)).toEqual({ versions: [], assessments: [] });
    };
    await refused(send(user, [one], [review(removed, ago(4))]), "stale");
    await refused(send(user, [removed], [review(removed, ago(3))]), "stale");
    await refused(send(user, [one], [review(one, addDays(today(), 4))]), "future_day");
    await refused(send(user, [one, precept("ONE", ago(1))], []), "title_taken");
    await refused(send(user, [one], [], randomUUID()), "lock_changed");
  });

  it("can't reach anyone else's journal", async () => {
    const other = await createUser();
    const theirs = await addPrecept(other, "Theirs", ago(5));
    expect((await errorFrom(send(user, [], [review(theirs, ago(2))]))).message).toBe("stale");
    await errorFrom(send(user, [{ ...precept("Mine", ago(5)), preceptId: theirs.preceptId }], []));
    // Even with their ids, nothing of theirs changes.
    await errorFrom(send(user, [theirs], [review(theirs, ago(2))]));
    expect(await read(user)).toEqual({ versions: [], assessments: [] });
    expect(await read(other)).toEqual({ versions: [theirs], assessments: [] });
  });

  it("must be locked when the account's journal is, and only then", async () => {
    const one = precept("One", ago(5));
    const lock = randomUUID();
    const text = "v1.AAAA.AAAA";
    await errorFrom(send(user, [one], [], null, text));
    await as(user, (q) => q("select public.set_journal_lock($1, null, '[]', '[]')", [lock]));
    expect((await errorFrom(send(user, [one], []))).message).toBe("lock_changed");
    expect((await errorFrom(send(user, [one], [], lock))).message).toBe("journal_locked");
    await send(user, [one], [review(one, ago(1))], lock, text);
    const rows = await owner(
      "select v.title, v.locked, a.status, a.locked as review from public.precept_versions v join public.assessments a on a.version_id = v.id where v.user_id = $1",
      [user],
    );
    expect(rows).toEqual([{ title: null, locked: text, status: null, review: text }]);
  });
});
