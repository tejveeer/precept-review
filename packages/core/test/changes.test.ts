import { describe, expect, it } from "vitest";
import {
  addDays,
  appliesOn,
  currentVersions,
  defaultApplyFrom,
  isCancelled,
  LIMITS,
  overlaps,
  planChanges,
  type ChangeRequest,
  type PreceptEdit,
} from "../src";
import { apply, assessment, random, version, type World } from "./helpers";

const TODAY = "2026-12-21";

const plan = (over: Partial<ChangeRequest>) =>
  planChanges({
    versions: [],
    assessments: [],
    today: TODAY,
    applyFrom: TODAY,
    edits: [],
    ...over,
  });

const edit = (
  versionId: string,
  title: string,
  boundary: string | null = null,
  wordingOnly = false,
): PreceptEdit => ({ type: "edit", versionId, title, boundary, wordingOnly });

const remove = (versionId: string): PreceptEdit => ({ type: "remove", versionId });

describe("default start date", () => {
  it("is today until today has an assessment, then tomorrow", () => {
    expect(defaultApplyFrom([], TODAY)).toBe(TODAY);
    expect(defaultApplyFrom([assessment("a", "2026-12-20")], TODAY)).toBe(TODAY);
    expect(defaultApplyFrom([assessment("a", TODAY)], TODAY)).toBe("2026-12-22");
  });
});

describe("adding", () => {
  it("starts on the chosen date with trimmed text", () => {
    expect(plan({ edits: [{ type: "add", title: " Silence ", boundary: " " }] })).toEqual({
      ok: true,
      operations: [{ type: "create", title: "Silence", boundary: null, effectiveFrom: TODAY }],
    });
  });
});

describe("editing", () => {
  const a = version("a", { title: "Phone", boundary: "None before noon" });

  it("starts a new version when the meaning changes", () => {
    expect(plan({ versions: [a], edits: [edit("a", "Phone", "None before two")] })).toEqual({
      ok: true,
      operations: [
        {
          type: "replace",
          versionId: "a",
          title: "Phone",
          boundary: "None before two",
          effectiveFrom: TODAY,
          moveAssessments: false,
        },
      ],
    });
  });

  it.each([
    ["only the wording changed", a, true],
    ["the version starts on the chosen date", { ...a, effectiveFrom: TODAY }, false],
    ["the version has not started", { ...a, effectiveFrom: "2027-01-05" }, false],
  ])("updates in place when %s", (_, v, wordingOnly) => {
    expect(plan({ versions: [v], edits: [edit("a", "Phones", null, wordingOnly)] })).toEqual({
      ok: true,
      operations: [{ type: "update", versionId: "a", title: "Phones", boundary: null }],
    });
  });

  it("ignores an edit that changes nothing but spaces", () => {
    expect(plan({ versions: [a], edits: [edit("a", " Phone", "None before noon ")] })).toEqual({
      ok: true,
      operations: [],
    });
  });

  it("asks about days already assessed", () => {
    const assessments = [
      assessment("a", "2026-12-18"),
      assessment("a", "2026-12-19"),
      assessment("a", "2026-12-20"),
      assessment("other", "2026-12-21"),
    ];
    const request = {
      versions: [a],
      assessments,
      applyFrom: "2026-12-19",
      edits: [edit("a", "New")],
    };
    expect(plan(request)).toEqual({
      ok: false,
      problem: {
        type: "change_has_assessments",
        versions: [{ versionId: "a", count: 2 }],
        dateAfterLast: "2026-12-21",
      },
    });

    const yes = plan({ ...request, moveAssessments: true });
    if (!yes.ok) throw new Error("Expected a plan");
    const after = apply({ versions: [a], assessments }, yes.operations);
    expect(after.assessments.filter((x) => x.versionId === "a").map((x) => x.date)).toEqual([
      "2026-12-18",
    ]);

    const no = plan({ ...request, applyFrom: "2026-12-21" });
    expect(no).toMatchObject({ ok: true, operations: [{ moveAssessments: false }] });
  });

  it("does not ask when only the wording changed", () => {
    const assessments = [assessment("a", TODAY)];
    expect(plan({ versions: [a], assessments, edits: [edit("a", "Phones", null, true)] }).ok).toBe(
      true,
    );
  });
});

describe("removing", () => {
  it("retires on the chosen date", () => {
    expect(
      plan({ versions: [version("a")], applyFrom: "2026-12-25", edits: [remove("a")] }),
    ).toEqual({
      ok: true,
      operations: [{ type: "retire", versionId: "a", retiredOn: "2026-12-25" }],
    });
  });

  it("cancels a version that has not started, whatever the chosen date", () => {
    const v = version("a", { effectiveFrom: "2027-01-05" });
    for (const applyFrom of [TODAY, "2027-02-01"])
      expect(plan({ versions: [v], applyFrom, edits: [remove("a")] })).toEqual({
        ok: true,
        operations: [{ type: "cancel", versionId: "a", reopenVersionId: null }],
      });
  });

  it("lets the old version carry on when an upcoming change is cancelled", () => {
    const old = version("a1", { preceptId: "a", title: "Phone", retiredOn: "2027-01-05" });
    const next = version("a2", { preceptId: "a", title: "Screen", effectiveFrom: "2027-01-05" });
    const versions = [old, next];
    const result = plan({ versions, edits: [remove("a2")] });
    expect(result).toEqual({
      ok: true,
      operations: [{ type: "cancel", versionId: "a2", reopenVersionId: "a1" }],
    });
    if (!result.ok) return;
    const after = apply({ versions, assessments: [] }, result.operations).versions;
    expect(currentVersions(after, TODAY)).toEqual([{ ...old, retiredOn: null }]);

    // Its title may have been taken in the meantime.
    const taken = version("b", { title: "phone", effectiveFrom: "2027-01-05" });
    expect(plan({ versions: [...versions, taken], edits: [remove("a2")] })).toMatchObject({
      problem: { type: "title_taken" },
    });
  });

  it("refuses to orphan assessments and offers the next safe date", () => {
    const versions = [version("a"), version("b")];
    const assessments = [assessment("a", "2026-12-19"), assessment("b", "2026-12-20")];
    const request = { versions, assessments, edits: [remove("a"), remove("b")] };
    expect(plan({ ...request, applyFrom: "2026-12-18", moveAssessments: true })).toEqual({
      ok: false,
      problem: {
        type: "removal_has_assessments",
        versionIds: ["a", "b"],
        earliestDate: "2026-12-21",
      },
    });
    expect(plan({ ...request, applyFrom: "2026-12-21" }).ok).toBe(true);
  });

  it("does not cancel a not-yet-started version that was assessed in another time zone", () => {
    const v = version("a", { effectiveFrom: "2026-12-22" });
    const request = {
      versions: [v],
      assessments: [assessment("a", "2026-12-22")],
      edits: [remove("a")],
    };
    expect(plan({ ...request, applyFrom: "2026-12-22" })).toMatchObject({
      problem: { type: "removal_has_assessments", earliestDate: "2026-12-23" },
    });
  });
});

describe("problems", () => {
  it("asks for a later date when a change would start before the version", () => {
    const v = version("a", { effectiveFrom: "2026-12-15" });
    for (const e of [edit("a", "New"), remove("a")])
      expect(plan({ versions: [v], applyFrom: "2026-12-10", edits: [e] })).toEqual({
        ok: false,
        problem: { type: "before_start", versionId: "a", startsOn: "2026-12-15" },
      });
  });

  it("rejects versions that are gone, already ending or edited twice", () => {
    const v = version("a", { retiredOn: "2027-01-01" });
    const problem = { type: "not_editable" };
    expect(plan({ edits: [remove("a")] })).toMatchObject({ problem });
    expect(plan({ versions: [v], edits: [edit("a", "New")] })).toMatchObject({ problem });
    expect(plan({ versions: [version("a")], edits: [remove("a"), remove("a")] })).toMatchObject({
      problem,
    });
  });

  it("checks the date and text", () => {
    const add = (title: string, boundary = "") =>
      plan({ edits: [{ type: "add", title, boundary }] });
    expect(plan({ applyFrom: "2026-02-30" })).toMatchObject({ problem: { type: "invalid_date" } });
    expect(add("  ")).toMatchObject({ problem: { type: "title_missing", edit: 0 } });
    expect(add("x".repeat(LIMITS.title)).ok).toBe(true);
    expect(add("x".repeat(LIMITS.title + 1))).toMatchObject({
      problem: { type: "too_long", field: "title" },
    });
    expect(add("x", "y".repeat(LIMITS.boundary + 1))).toMatchObject({
      problem: { type: "too_long", field: "boundary" },
    });
  });

  it("rejects a title in use on the same days, ignoring case and spaces", () => {
    const a = version("a", { title: "Phone" });
    const add: PreceptEdit = { type: "add", title: "phone ", boundary: null };
    const taken = { problem: { type: "title_taken" } };
    expect(plan({ versions: [a], edits: [add] })).toMatchObject(taken);
    expect(plan({ edits: [add, add] })).toMatchObject(taken);
    expect(plan({ versions: [{ ...a, retiredOn: "2026-12-25" }], edits: [add] })).toMatchObject(
      taken,
    );
  });

  it("allows a title to be reused once it is free", () => {
    const a = version("a", { title: "Phone" });
    const add: PreceptEdit = { type: "add", title: "Phone", boundary: null };
    expect(plan({ versions: [{ ...a, retiredOn: TODAY }], edits: [add] }).ok).toBe(true);
    expect(plan({ versions: [a], edits: [remove("a"), add] }).ok).toBe(true);
  });

  it("lets two precepts swap titles", () => {
    const versions = [version("a", { title: "One" }), version("b", { title: "Two" })];
    expect(plan({ versions, edits: [edit("a", "Two"), edit("b", "One")] }).ok).toBe(true);
  });
});

describe("random change sequences", () => {
  it("never break history", () => {
    let saved = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const r = random(seed);
      let today = "2026-12-01";
      let world: World = { versions: [], assessments: [] };
      for (let step = 0; step < 12; step++) {
        today = addDays(today, r.int(3));
        for (const v of currentVersions(world.versions, today))
          if (
            appliesOn(v, today) &&
            r.chance(0.6) &&
            !world.assessments.some((x) => x.versionId === v.id && x.date === today)
          )
            world.assessments = [...world.assessments, assessment(v.id, today)];

        const open = currentVersions(world.versions, today).filter((v) => v.retiredOn === null);
        const title = () => r.pick(["A", "B", "C", "D", "E"]);
        const edits: PreceptEdit[] = open
          .filter(() => r.chance(0.5))
          .map((v) =>
            r.chance(0.3)
              ? remove(v.id)
              : edit(v.id, r.chance(0.5) ? v.title : title(), r.pick([null, "x"]), r.chance(0.3)),
          );
        if (r.chance(0.6)) edits.push({ type: "add", title: title(), boundary: null });

        const result = planChanges({
          ...world,
          today,
          applyFrom: r.dayNear(today, 4),
          edits,
          moveAssessments: r.chance(0.5),
        });
        if (!result.ok) continue;
        saved++;
        const before = world;
        world = apply(world, result.operations);

        const where = `seed ${String(seed)}, step ${String(step)}`;
        const live = world.versions.filter((v) => !isCancelled(v));
        for (const [i, v] of live.entries())
          for (const other of live.slice(i + 1))
            if (overlaps(v, other)) {
              expect(v.preceptId, where).not.toBe(other.preceptId);
              expect(v.title, where).not.toBe(other.title);
            }
        // Nothing is lost, and each assessment belongs to a version that applied that day.
        expect(world.assessments.length, where).toBe(before.assessments.length);
        expect(world.versions.length, where).toBeGreaterThanOrEqual(before.versions.length);
        for (const a of world.assessments) {
          const owner = world.versions.find((v) => v.id === a.versionId);
          expect(owner && appliesOn(owner, a.date), where).toBe(true);
        }
      }
    }
    expect(saved).toBeGreaterThan(5000);
  });
});
