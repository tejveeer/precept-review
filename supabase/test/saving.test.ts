import {
  addDays,
  appliesOn,
  editEntry,
  planChanges,
  changePreceptsOperations,
  type PreceptEdit,
  type PreceptVersion,
} from "@precept-review/core";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { apply, random } from "../../packages/core/test/helpers";
import {
  addPrecept,
  callChange,
  callSave,
  change,
  entry,
  loadAssessments,
  loadVersions,
  saveDraft,
  today,
} from "./api";
import { as, createUser, errorFrom, owner, pool } from "./database";

let user: string;
beforeEach(async () => {
  user = await createUser();
});
afterAll(() => pool.end());

const expected = (v: PreceptVersion) => ({
  title: v.title,
  boundary: v.boundary,
  effective_from: v.effectiveFrom,
  retired_on: v.retiredOn,
});
const daysAgo = (n: number) => addDays(today(), -n);

describe("saving a day", () => {
  it("creates, updates and returns the day's assessments", async () => {
    const a = await addPrecept(user, "A");
    const b = await addPrecept(user, "B");
    await callSave(user, today(), [entry(a.id, "fragile", "  late "), entry(b.id)]);
    const saved = { [a.id]: { status: "fragile" as const, observation: "late" } };
    const rows = await saveDraft(
      user,
      today(),
      editEntry({}, saved, a.id, { status: "breached", observation: "" }),
    );
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r["version_id"] === a.id)).toMatchObject({
      status: "breached",
      observation: null,
    });
  });

  it("saves nothing when any entry changed elsewhere", async () => {
    const a = await addPrecept(user, "A");
    const b = await addPrecept(user, "B");
    await callSave(user, today(), [entry(a.id, "fragile")]);
    const error = await errorFrom(callSave(user, today(), [entry(b.id), entry(a.id, "stable")]));
    expect(error).toMatchObject({
      message: "changed_elsewhere",
      detail: { version_ids: [a.id] },
    });
    expect(await as(user, loadAssessments)).toEqual([
      { versionId: a.id, date: today(), status: "fragile", observation: null },
    ]);
  });

  it("lets only one of two simultaneous saves through", async () => {
    const a = await addPrecept(user, "A");
    const results = await Promise.allSettled(
      ["stable", "breached", "fragile"].map((s) => callSave(user, today(), [entry(a.id, s)])),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected") expect(r.reason).toMatchObject({ message: "changed_elsewhere" });
    expect(await as(user, loadAssessments)).toHaveLength(1);
  });

  it("refuses future days, missing statuses and days the precept does not cover", async () => {
    const a = await addPrecept(user, "A");
    const save = (day: string, e: unknown) => errorFrom(callSave(user, day, [e]));
    expect((await save(addDays(today(), 1), entry(a.id))).message).toBe("future_day");
    expect((await save(today(), { ...entry(a.id), status: null })).message).toBe("status_missing");
    expect((await save(daysAgo(1), entry(a.id))).message).toBe("not_in_effect");
    expect((await save(today(), entry(a.id, "satisfied"))).code).toBe("22P02");
    expect((await save(today(), entry(a.id, "stable", "x".repeat(2001)))).code).toBe("23514");
  });

  it("decides what today is from the user's time zone", async () => {
    const east = await createUser("Pacific/Kiritimati");
    const west = await createUser("Pacific/Pago_Pago");
    const [row] = await owner<{ day: string }>(
      "select (now() at time zone 'Pacific/Kiritimati')::date as day",
    );
    const day = row?.day ?? "";
    for (const u of [east, west])
      await callChange(u, [{ type: "create", title: "A", effective_from: "2020-01-01" }]);
    const id = async (u: string) => (await as(u, loadVersions))[0]?.id ?? "";
    await callSave(east, day, [entry(await id(east))]);
    // Pago Pago is 25 hours behind Kiritimati, so it is never the same date there.
    expect((await errorFrom(callSave(west, day, [entry(await id(west))]))).message).toBe(
      "future_day",
    );
  });

  it("needs a profile and a real time zone", async () => {
    const newcomer = await createUser(null);
    expect((await errorFrom(callSave(newcomer, today(), []))).message).toBe("profile_missing");
    expect((await errorFrom(createUser("Mars/Olympus"))).message).toBe("invalid_timezone");
  });
});

describe("changing precepts", () => {
  it("replaces a version and moves assessments when asked", async () => {
    const a = await addPrecept(user, "A", daysAgo(5));
    for (const n of [3, 2, 1]) await callSave(user, daysAgo(n), [entry(a.id)]);
    const edit: PreceptEdit = {
      type: "edit",
      versionId: a.id,
      title: "A",
      boundary: "New",
      wordingOnly: false,
    };
    const versions = await change(user, [edit], daysAgo(2), true);
    const next = versions.find((v) => v.boundary === "New");
    expect(next).toMatchObject({ preceptId: a.preceptId, effectiveFrom: daysAgo(2) });
    expect((await as(user, loadAssessments)).map((x) => x.versionId)).toEqual([
      a.id,
      next?.id,
      next?.id,
    ]);
  });

  it("brings the old version back when an upcoming change is cancelled", async () => {
    const a = await addPrecept(user, "A", daysAgo(5));
    const edit: PreceptEdit = {
      type: "edit",
      versionId: a.id,
      title: "B",
      boundary: null,
      wordingOnly: false,
    };
    const scheduled = await change(user, [edit], addDays(today(), 3));
    const next = scheduled.find((v) => v.title === "B");
    const after = await change(user, [{ type: "remove", versionId: next?.id ?? "" }]);
    expect(after.find((v) => v.id === a.id)).toEqual(a);
    expect(after.filter((v) => appliesOn(v, addDays(today(), 9)))).toHaveLength(1);
  });

  it("refuses a plan made from an outdated page", async () => {
    const a = await addPrecept(user, "A", daysAgo(5));
    const retire = { type: "retire", version_id: a.id, retired_on: today(), expected: expected(a) };
    await change(user, [
      { type: "edit", versionId: a.id, title: "A2", boundary: null, wordingOnly: true },
    ]);
    expect((await errorFrom(callChange(user, [retire]))).message).toBe("stale");
  });

  it("refuses to orphan an assessment saved after the plan was made", async () => {
    const a = await addPrecept(user, "A", daysAgo(5));
    await callSave(user, today(), [entry(a.id)]);
    const base = { version_id: a.id, expected: expected(a) };
    for (const op of [
      { type: "retire", retired_on: today(), ...base },
      { type: "replace", title: "B", effective_from: daysAgo(1), move_assessments: false, ...base },
    ])
      expect((await errorFrom(callChange(user, [op]))).message, op.type).toBe("stale");
    expect(await as(user, loadVersions)).toEqual([a]);
  });

  it("refuses to cancel a version that has already started", async () => {
    const a = await addPrecept(user, "A");
    const cancel = { type: "cancel", version_id: a.id, expected: expected(a) };
    expect((await errorFrom(callChange(user, [cancel]))).message).toBe("stale");
  });

  it("saves all of a request or none of it", async () => {
    await addPrecept(user, "A");
    const create = (title: string) => ({ type: "create", title, effective_from: today() });
    const error = await errorFrom(callChange(user, [create("B"), create(" a ")]));
    expect(error).toMatchObject({ message: "title_taken" });
    expect(await as(user, loadVersions)).toHaveLength(1);
    expect(await as(user, (q) => q("select 1 from public.precepts"))).toHaveLength(1);
  });

  it("does not let two devices add the same precept at once", async () => {
    const create = { type: "create", title: "A", effective_from: today() };
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => callChange(user, [create])));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await as(user, loadVersions)).toHaveLength(1);
  });

  it("rejects malformed requests", async () => {
    const a = await addPrecept(user, "A");
    const base = { version_id: a.id, expected: expected(a) };
    for (const bad of [
      {},
      null,
      [{ type: "delete", ...base }],
      [{ type: "create", title: "B" }],
      [{ type: "retire", ...base }],
      [{ type: "retire", retired_on: daysAgo(1), ...base }],
      [{ type: "replace", title: "B", effective_from: today(), ...base }],
      [
        { type: "retire", retired_on: today(), ...base },
        { type: "update", title: "B", ...base },
      ],
    ])
      expect((await errorFrom(callChange(user, bad))).message).toBe("invalid_request");
    for (const title of ["  ", "x".repeat(121)])
      await errorFrom(callChange(user, [{ type: "create", title, effective_from: today() }]));
    expect(await as(user, loadVersions)).toEqual([a]);
  });
});

describe("table limits", () => {
  it("never lets two versions of one precept overlap, even by direct edit", async () => {
    const a = await addPrecept(user, "A");
    const insert = as(user, (q) =>
      q("insert into public.precept_versions (precept_id, title) values ($1, 'x')", [a.preceptId]),
    );
    expect((await errorFrom(insert)).code).toBe("23P01");
  });
});

describe("reordering", () => {
  const order = async () =>
    (await as(user, loadVersions)).sort((x, y) => x.position - y.position).map((v) => v.title);
  const reorder = (ids: string[]) =>
    as(user, (q) => q("select public.reorder_precepts($1)", [ids]));

  it("saves the order, and refuses a list that is out of date", async () => {
    const [a, b, c] = [
      await addPrecept(user, "A"),
      await addPrecept(user, "B"),
      await addPrecept(user, "C"),
    ];
    expect(await order()).toEqual(["A", "B", "C"]);
    await reorder([c.preceptId, a.preceptId, b.preceptId]);
    expect(await order()).toEqual(["C", "A", "B"]);
    for (const bad of [[a.preceptId, b.preceptId], [a.preceptId, a.preceptId, b.preceptId], []])
      expect((await errorFrom(reorder(bad))).message).toBe("stale");
    expect(await order()).toEqual(["C", "A", "B"]);
  });
});

describe("the database and the shared rules", () => {
  it("agree on random changes", async () => {
    let saved = 0;
    // Same content, ignoring IDs the database chose itself.
    const shape = (
      versions: PreceptVersion[],
      assessments: { versionId: string; date: string }[],
    ) =>
      versions
        .map((v) => ({
          title: v.title,
          boundary: v.boundary,
          from: v.effectiveFrom,
          to: v.retiredOn,
          dates: assessments
            .filter((x) => x.versionId === v.id)
            .map((x) => x.date)
            .sort(),
        }))
        .map((v) => JSON.stringify(v))
        .sort();

    for (let seed = 1; seed <= 60; seed++) {
      const r = random(seed);
      const u = await createUser();
      for (let step = 0; step < 12; step++) {
        const world = await as(u, async (q) => ({
          versions: await loadVersions(q),
          assessments: await loadAssessments(q),
        }));
        const open = world.versions.filter((v) => v.retiredOn === null);
        const title = () => r.pick(["A", "B", "C", "D", "E"]);
        const edits = open
          .filter(() => r.chance(0.5))
          .map((v): PreceptEdit =>
            r.chance(0.3)
              ? { type: "remove", versionId: v.id }
              : {
                  type: "edit",
                  versionId: v.id,
                  title: r.chance(0.5) ? v.title : title(),
                  boundary: r.pick([null, "x"]),
                  wordingOnly: r.chance(0.3),
                },
          );
        if (r.chance(0.7)) edits.push({ type: "add", title: title(), boundary: null });
        const plan = planChanges({
          ...world,
          today: today(),
          applyFrom: r.dayNear(daysAgo(2), 6),
          edits,
          moveAssessments: r.chance(0.6),
        });
        if (plan.ok) {
          saved++;
          await callChange(u, changePreceptsOperations(plan.operations, world.versions));
          const after = await as(u, async (q) => ({
            versions: await loadVersions(q),
            assessments: await loadAssessments(q),
          }));
          const wanted = apply(world, plan.operations);
          expect(shape(after.versions, after.assessments), `seed ${String(seed)}`).toEqual(
            shape(wanted.versions, wanted.assessments),
          );
        }
        const day = daysAgo(r.int(5));
        const due = (await as(u, loadVersions)).filter(
          (v) =>
            appliesOn(v, day) && r.chance(0.5) && !world.assessments.some((x) => x.date === day),
        );
        if (due.length)
          await callSave(
            u,
            day,
            due.map((v) => entry(v.id)),
          ).catch((error: unknown) => {
            if (!(error instanceof Error) || error.message !== "changed_elsewhere") throw error;
          });
      }
    }
    expect(saved).toBeGreaterThan(150);
  });
});
