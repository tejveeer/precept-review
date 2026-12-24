import { describe, expect, it } from "vitest";
import {
  changeDevicePrecepts,
  daysReviewed,
  emptyDeviceJournal,
  planChanges,
  planMove,
  readDeviceJournal,
  reorderDevicePrecepts,
  saveDeviceDay,
  type DeviceJournal,
  type PreceptEdit,
  type Status,
} from "../src";
import { assessment, version } from "./helpers";

const TODAY = "2026-12-24";
let made = 0;
const newId = () => `id-${String(++made)}`;

/** Plans with the shared rules and saves, exactly as the app does. */
function change(journal: DeviceJournal, edits: PreceptEdit[], today = TODAY): DeviceJournal {
  const plan = planChanges({ ...journal, today, edits });
  if (!plan.ok) throw new Error(plan.problem.type);
  return changeDevicePrecepts(journal, plan.operations, journal.versions, newId);
}
const start = (...titles: string[]) =>
  change(
    emptyDeviceJournal("America/Toronto"),
    titles.map((title) => ({ type: "add", title, boundary: null })),
  );
const entry = (version_id: string, status: Status, expected: Status | null = null) => ({
  version_id,
  status,
  observation: null,
  expected_status: expected,
  expected_observation: null,
});
const idOf = (journal: DeviceJournal, title: string) =>
  journal.versions.find((v) => v.title === title)?.id ?? "";

describe("precepts on the device", () => {
  it("adds them in order, starting today", () => {
    const { versions } = start("One", "Two");
    expect(versions).toMatchObject([
      { title: "One", position: 1, effectiveFrom: TODAY, retiredOn: null },
      { title: "Two", position: 2 },
    ]);
    expect(new Set(versions.flatMap((v) => [v.id, v.preceptId])).size).toBe(4);
  });

  it("edits, removes and restores them", () => {
    const first = start("One", "Two");
    const id = idOf(first, "One");
    const edited = change(first, [{ type: "edit", versionId: id, title: "Uno", boundary: "b" }]);
    expect(edited.versions[0]).toMatchObject({ id, title: "Uno", boundary: "b" });
    const reviewed = saveDeviceDay(edited, TODAY, [entry(id, "stable")], TODAY);
    const removed = change(reviewed, [{ type: "remove", versionId: id }]);
    expect(removed.versions[0]?.retiredOn).toBe("2026-12-25");
    expect(removed.assessments).toHaveLength(1);
    const restored = change(removed, [{ type: "add", title: "uno", boundary: null }]);
    expect(restored.versions).toHaveLength(2);
    expect(restored.versions[0]).toMatchObject({ id, retiredOn: null });
  });

  it("refuses a change planned from something older", () => {
    const first = start("One");
    const id = idOf(first, "One");
    const newer = change(first, [{ type: "edit", versionId: id, title: "Uno", boundary: null }]);
    const update = { type: "update", versionId: id, title: "Eins", boundary: null } as const;
    const save = (journal: DeviceJournal, seen = first.versions) =>
      changeDevicePrecepts(journal, [update], seen, newId);
    expect(() => save(newer)).toThrow("stale");
    expect(() => save(emptyDeviceJournal("UTC"))).toThrow("stale");
    expect(() => save(first, [])).toThrow("stale");
    const reviewed = saveDeviceDay(first, TODAY, [entry(id, "stable")], TODAY);
    expect(() =>
      changeDevicePrecepts(
        reviewed,
        [{ type: "retire", versionId: id, retiredOn: TODAY }],
        first.versions,
        newId,
      ),
    ).toThrow("stale");
  });

  it("refuses a title used twice", () => {
    const create = { type: "create", title: "ONE ", boundary: null, effectiveFrom: TODAY } as const;
    const first = start("One");
    expect(() => changeDevicePrecepts(first, [create], first.versions, newId)).toThrow(
      "title_taken",
    );
  });

  it("reorders the current ones", () => {
    const journal = start("One", "Two");
    const ids = journal.versions.map((v) => v.preceptId).reverse();
    expect(reorderDevicePrecepts(journal, ids).versions.map((v) => v.position)).toEqual([2, 1]);
    expect(() => reorderDevicePrecepts(journal, ids.slice(1))).toThrow("stale");
    const removed = change(journal, [{ type: "remove", versionId: idOf(journal, "One") }]);
    expect(reorderDevicePrecepts(removed, ids.slice(0, 1)).versions[0]?.position).toBe(1);
  });
});

describe("reviews on the device", () => {
  const journal = start("One", "Two");
  const id = idOf(journal, "One");

  it("saves and replaces them, and never fills one in", () => {
    const saved = saveDeviceDay(journal, TODAY, [entry(id, "stable")], TODAY);
    expect(saved.assessments).toEqual([assessment(id, TODAY, "stable")]);
    const again = saveDeviceDay(saved, TODAY, [entry(id, "fragile", "stable")], TODAY);
    expect(again.assessments).toEqual([assessment(id, TODAY, "fragile")]);
  });

  it("refuses what the database would", () => {
    const save =
      (day: string, ...entries: ReturnType<typeof entry>[]) =>
      () =>
        saveDeviceDay(journal, day, entries, TODAY);
    expect(save("2026-12-25", entry(id, "stable"))).toThrow("future_day");
    expect(save("2026-12-23", entry(id, "stable"))).toThrow("not_in_effect");
    expect(save(TODAY, entry("gone", "stable"))).toThrow("stale");
    expect(save(TODAY, entry(id, "stable", "breached"))).toThrow("changed_elsewhere");
  });
});

it("reads back what it stored, and nothing else", () => {
  const journal = start("One");
  expect(readDeviceJournal(JSON.stringify(journal))).toEqual(journal);
  for (const text of ["null", "{}", '{"format":2}', '{"format":1,"timeZone":"UTC"}', "x"])
    expect(() => readDeviceJournal(text)).toThrow();
});

describe("moving to an account", () => {
  const device = {
    versions: [
      version("b", { title: "Two", position: 2, effectiveFrom: "2026-12-20" }),
      version("a", { title: "One", position: 1, effectiveFrom: "2026-12-20" }),
      version("old", { title: "One", effectiveFrom: "2026-12-01", retiredOn: "2026-12-05" }),
      version("never", { effectiveFrom: TODAY, retiredOn: TODAY }),
    ],
    assessments: [
      assessment("a", "2026-12-20", "stable"),
      assessment("a", "2026-12-21", "fragile"),
      assessment("b", "2026-12-20", "breached"),
      assessment("old", "2026-12-02", "stable"),
    ],
  };

  it("brings everything to an empty account, in order", () => {
    const { precepts, reviews } = planMove(device, { versions: [], assessments: [] });
    expect(precepts.map((v) => v.id)).toEqual(["a", "old", "b"]);
    expect(reviews).toEqual(device.assessments);
  });

  it("joins precepts with the same title, and keeps the account's reviews", () => {
    const account = {
      versions: [
        version("mine", { title: " one" }),
        version("gone", { title: "Two", retiredOn: TODAY }),
      ],
      assessments: [assessment("mine", "2026-12-20", "breached")],
    };
    const { precepts, reviews } = planMove(device, account);
    expect(precepts.map((v) => v.id)).toEqual(["old", "b"]);
    expect(reviews).toEqual([
      assessment("mine", "2026-12-21", "fragile"),
      assessment("b", "2026-12-20", "breached"),
      assessment("old", "2026-12-02", "stable"),
    ]);
  });

  it("has nothing left to add once it is done", () => {
    expect(planMove(device, device)).toEqual({ precepts: [], reviews: [] });
  });

  it("counts days, not reviews", () => {
    expect(daysReviewed(device.assessments)).toBe(3);
  });
});
