import { describe, expect, it } from "vitest";
import {
  appliesOn,
  currentPreceptIds,
  currentVersions,
  isCancelled,
  isOrderCurrent,
  moveItem,
  overlaps,
  textLength,
  textOrNull,
  versionsForDay,
} from "../src";
import { assessment, version } from "./helpers";

const ids = (list: { id: string }[]) => list.map((v) => v.id);

describe("when a version applies", () => {
  it("includes the first day and excludes the retirement day", () => {
    const v = version("a", { effectiveFrom: "2026-12-10", retiredOn: "2026-12-20" });
    expect(appliesOn(v, "2026-12-09")).toBe(false);
    expect(appliesOn(v, "2026-12-10")).toBe(true);
    expect(appliesOn(v, "2026-12-19")).toBe(true);
    expect(appliesOn(v, "2026-12-20")).toBe(false);
  });

  it("treats missing dates as always and still open", () => {
    expect(appliesOn(version("a"), "1999-01-01")).toBe(true);
    expect(appliesOn(version("a"), "2099-01-01")).toBe(true);
  });

  it("never applies once cancelled before it began", () => {
    const v = version("a", { effectiveFrom: "2026-12-10", retiredOn: "2026-12-10" });
    expect(isCancelled(v)).toBe(true);
    expect(appliesOn(v, "2026-12-10")).toBe(false);
    expect(overlaps(v, version("b"))).toBe(false);
    expect(versionsForDay([v], [], "2026-12-10")).toEqual([]);
    expect(currentVersions([v], "2026-12-01")).toEqual([]);
  });

  it("does not count back-to-back versions as overlapping", () => {
    const first = version("a", { retiredOn: "2026-12-10" });
    const second = version("b", { effectiveFrom: "2026-12-10" });
    expect(overlaps(first, second)).toBe(false);
    expect(overlaps(second, first)).toBe(false);
    expect(overlaps(first, version("c", { effectiveFrom: "2026-12-09" }))).toBe(true);
  });
});

describe("lists", () => {
  const a = version("a", { position: 2 });
  const b = version("b", { position: 1, retiredOn: "2026-12-15" });
  const later = version("c", { position: 3, effectiveFrom: "2026-12-30" });

  it("shows a day's versions in the user's order", () => {
    expect(ids(versionsForDay([a, b, later], [], "2026-12-10"))).toEqual(["b", "a"]);
    expect(ids(versionsForDay([a, b, later], [], "2026-12-20"))).toEqual(["a"]);
  });

  it("also shows a version assessed on a day it does not apply", () => {
    const records = [assessment("b", "2026-12-20")];
    expect(ids(versionsForDay([a, b], records, "2026-12-20"))).toEqual(["b", "a"]);
    expect(ids(versionsForDay([a, b], records, "2026-12-21"))).toEqual(["a"]);
  });

  it("lists current and upcoming versions, and each precept once", () => {
    const old = version("d1", { preceptId: "d", position: 4, retiredOn: "2026-12-25" });
    const next = version("d2", { preceptId: "d", position: 4, effectiveFrom: "2026-12-25" });
    const all = [next, old, later, a, b];
    expect(ids(currentVersions(all, "2026-12-15"))).toEqual(["a", "c", "d1", "d2"]);
    expect(currentPreceptIds(all, "2026-12-15")).toEqual(["p-a", "p-c", "d"]);
  });

  it("keeps a stable order when positions tie", () => {
    expect(ids(currentVersions([version("y"), version("x")], "2026-12-15"))).toEqual(["x", "y"]);
  });
});

describe("reordering", () => {
  it("moves one item and clamps to the ends", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b"], 0, 9)).toEqual(["b", "a"]);
    expect(moveItem(["a", "b"], 1, -4)).toEqual(["b", "a"]);
    expect(moveItem(["a", "b"], 7, 0)).toEqual(["a", "b"]);
  });

  it("notices precepts added, removed or repeated since", () => {
    expect(isOrderCurrent(["b", "a"], ["a", "b"])).toBe(true);
    expect(isOrderCurrent(["b", "a"], ["a", "b", "c"])).toBe(false);
    expect(isOrderCurrent(["b", "a"], ["a", "c"])).toBe(false);
    expect(isOrderCurrent(["a", "a"], ["a", "b"])).toBe(false);
  });
});

describe("text", () => {
  it("trims, and treats blank as missing", () => {
    expect(textOrNull("  x ")).toBe("x");
    expect(textOrNull("   ")).toBeNull();
    expect(textOrNull(null)).toBeNull();
  });

  it("counts an emoji as one character, as Postgres does", () => {
    expect(textLength("a🧘")).toBe(2);
  });
});
