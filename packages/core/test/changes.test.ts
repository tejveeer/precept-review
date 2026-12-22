import { describe, expect, it } from "vitest";
import {
  addDays,
  appliesOn,
  buildWeek,
  currentVersions,
  LIMITS,
  planChanges,
  versionsForDay,
  type ChangeRequest,
  type PreceptEdit,
} from "../src";
import { apply, assessment, random, version, type World } from "./helpers";

const TODAY = "2026-12-23"; // A Wednesday

const plan = (over: Partial<ChangeRequest>) =>
  planChanges({ versions: [], assessments: [], today: TODAY, edits: [], ...over });

/** The operations of a plan that must succeed. */
const operations = (over: Partial<ChangeRequest>) => {
  const result = plan(over);
  if (!result.ok) throw new Error(result.problem.type);
  return result.operations;
};

const add = (title: string, boundary: string | null = null): PreceptEdit => ({
  type: "add",
  title,
  boundary,
});
const edit = (versionId: string, title: string, boundary: string | null = null): PreceptEdit => ({
  type: "edit",
  versionId,
  title,
  boundary,
});
const remove = (versionId: string): PreceptEdit => ({ type: "remove", versionId });

describe("adding", () => {
  it("starts today with trimmed text", () => {
    expect(operations({ edits: [add(" Silence ", " ")] })).toEqual([
      { type: "create", title: "Silence", boundary: null, effectiveFrom: TODAY },
    ]);
  });

  it("brings back a precept removed this week, keeping its line unless a new one is given", () => {
    const old = version("a", { title: "Phone", boundary: "After ten", retiredOn: "2026-12-22" });
    const back = { type: "restore", versionId: "a", title: "phone" };
    expect(operations({ versions: [old], edits: [add("phone")] })).toEqual([
      { ...back, boundary: "After ten" },
    ]);
    expect(operations({ versions: [old], edits: [add("phone", "After nine")] })).toEqual([
      { ...back, boundary: "After nine" },
    ]);
  });

  it("starts afresh when it was last on the list in an earlier week", () => {
    const old = version("a", { title: "Phone", retiredOn: "2026-12-21" });
    expect(operations({ versions: [old], edits: [add("Phone")] })).toMatchObject([
      { type: "create" },
    ]);
  });

  it("treats removing and adding the same title in one save as an edit", () => {
    const a = version("a", { title: "Phone" });
    expect(operations({ versions: [a], edits: [remove("a"), add("Phone", "After ten")] })).toEqual([
      { type: "update", versionId: "a", title: "Phone", boundary: "After ten" },
    ]);
  });
});

describe("editing", () => {
  const a = version("a", { title: "Phone", boundary: "None before noon" });

  it("changes the wording in place, even once today is reviewed", () => {
    expect(
      operations({
        versions: [a],
        assessments: [assessment("a", TODAY)],
        edits: [edit("a", " Phones ", "")],
      }),
    ).toEqual([{ type: "update", versionId: "a", title: "Phones", boundary: null }]);
  });

  it("ignores an edit that changes nothing but spaces", () => {
    expect(
      operations({ versions: [a], edits: [edit("a", " Phone", "None before noon ")] }),
    ).toEqual([]);
  });
});

describe("removing", () => {
  const a = version("a");
  const retiredOn = (over: Partial<ChangeRequest>) => {
    const [op] = operations({ versions: [a], edits: [remove("a")], ...over });
    return op?.type === "retire" ? op.retiredOn : null;
  };

  it("takes effect today, or tomorrow once today is reviewed", () => {
    expect(retiredOn({})).toBe(TODAY);
    expect(retiredOn({ assessments: [assessment("other", TODAY)] })).toBe(TODAY);
    expect(retiredOn({ assessments: [assessment("a", TODAY)] })).toBe("2026-12-24");
  });

  it("keeps a review or a start that a change of time zone left in the future", () => {
    expect(retiredOn({ assessments: [assessment("a", "2026-12-24")] })).toBe("2026-12-25");
    expect(retiredOn({ versions: [{ ...a, effectiveFrom: "2026-12-24" }] })).toBe("2026-12-24");
  });

  it("leaves the list at once but stays in its week, with the days already reviewed", () => {
    const world = { versions: [a], assessments: [assessment("a", "2026-12-21")] };
    const after = apply(world, operations({ ...world, edits: [remove("a")] }));
    expect(currentVersions(after.versions)).toEqual([]);
    expect(versionsForDay(after.versions, after.assessments, TODAY)).toEqual([]);
    const { rows } = buildWeek(after.versions, after.assessments, TODAY, TODAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.cells.map((c) => c.state)).toEqual([
      "stable",
      "not_assessed",
      ...Array<string>(5).fill("not_in_effect"),
    ]);
    expect(buildWeek(after.versions, after.assessments, "2026-12-30", "2026-12-30").rows).toEqual(
      [],
    );
  });
});

describe("problems", () => {
  it("rejects precepts that are gone, already removed or edited twice", () => {
    const problem = { type: "not_editable" };
    expect(plan({ edits: [remove("a")] })).toMatchObject({ problem });
    expect(
      plan({ versions: [version("a", { retiredOn: "2027-01-01" })], edits: [edit("a", "New")] }),
    ).toMatchObject({ problem });
    expect(plan({ versions: [version("a")], edits: [remove("a"), remove("a")] })).toMatchObject({
      problem,
    });
  });

  it("checks the text", () => {
    expect(plan({ edits: [add("  ")] })).toMatchObject({
      problem: { type: "title_missing", edit: 0 },
    });
    expect(plan({ edits: [add("x".repeat(LIMITS.title))] }).ok).toBe(true);
    expect(plan({ edits: [add("x".repeat(LIMITS.title + 1))] })).toMatchObject({
      problem: { type: "too_long", field: "title" },
    });
    expect(plan({ edits: [add("x", "y".repeat(LIMITS.boundary + 1))] })).toMatchObject({
      problem: { type: "too_long", field: "boundary" },
    });
  });

  it("rejects a title already on the list, ignoring case and spaces", () => {
    const a = version("a", { title: "Phone" });
    const taken = { problem: { type: "title_taken" } };
    expect(plan({ versions: [a], edits: [add("phone ")] })).toMatchObject(taken);
    expect(plan({ edits: [add("Phone"), add("phone")] })).toMatchObject(taken);
    expect(plan({ versions: [a, version("b")], edits: [edit("b", "PHONE")] })).toMatchObject(taken);
  });

  it("lets two precepts swap titles", () => {
    const versions = [version("a", { title: "One" }), version("b", { title: "Two" })];
    expect(plan({ versions, edits: [edit("a", "Two"), edit("b", "One")] }).ok).toBe(true);
  });
});

describe("random change sequences", () => {
  it("never lose a review or list a precept twice", () => {
    let saved = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const r = random(seed);
      let today = "2026-12-01";
      let world: World = { versions: [], assessments: [] };
      for (let step = 0; step < 12; step++) {
        today = addDays(today, r.int(3));
        for (const v of currentVersions(world.versions))
          if (
            appliesOn(v, today) &&
            r.chance(0.6) &&
            !world.assessments.some((x) => x.versionId === v.id && x.date === today)
          )
            world.assessments = [...world.assessments, assessment(v.id, today)];

        const title = () => r.pick(["A", "B", "C", "D", "E"]);
        const edits = currentVersions(world.versions)
          .filter(() => r.chance(0.5))
          .map((v) => (r.chance(0.4) ? remove(v.id) : edit(v.id, v.title, r.pick([null, "x"]))));
        if (r.chance(0.6)) edits.push(add(title()));

        const result = planChanges({ ...world, today, edits });
        if (!result.ok) continue;
        saved++;
        const before = world;
        world = apply(world, result.operations);

        const where = `seed ${String(seed)}, step ${String(step)}`;
        const titles = buildWeek(world.versions, world.assessments, today, today).rows.map(
          (row) => row.version.title,
        );
        expect(new Set(titles).size, where).toBe(titles.length);
        expect(world.assessments, where).toEqual(before.assessments);
        for (const a of world.assessments) {
          const owner = world.versions.find((v) => v.id === a.versionId);
          expect(owner && appliesOn(owner, a.date), where).toBe(true);
        }
      }
    }
    expect(saved).toBeGreaterThan(5000);
  });
});
