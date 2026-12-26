import { describe, expect, it } from "vitest";
import { exampleHistory, keptPercent, monthsUntil, monthTallies, preceptTallies } from "../src";
import { assessment, version } from "./helpers";

const TODAY = "2026-12-23";
const tally = (stable: number, fragile: number, breached: number) => ({
  counts: { stable, fragile, breached },
  assessed: stable + fragile + breached,
});

describe("monthly statistics", () => {
  it("counts Stable and Fragile as kept, out of assessed days only", () => {
    expect(keptPercent(tally(5, 2, 3))).toBe(70);
    expect(keptPercent(tally(0, 4, 0))).toBe(100);
    expect(keptPercent(tally(0, 0, 4))).toBe(0);
    expect(keptPercent(tally(0, 0, 0))).toBeNull();
  });

  it("never rounds a breach away, nor a day it was kept", () => {
    expect(keptPercent(tally(299, 0, 1))).toBe(99);
    expect(keptPercent(tally(1, 0, 299))).toBe(1);
  });

  it("puts the most breached precept first, and keeps the person's order in ties", () => {
    const three = [version("c", { position: 3 }), version("a"), version("b", { position: 2 })];
    const rows = preceptTallies(
      three,
      [
        assessment("c", "2026-12-01", "breached"),
        assessment("c", "2026-12-02"),
        assessment("a", "2026-12-01", "fragile"),
        assessment("a", "2026-11-30", "breached"),
      ],
      TODAY,
      TODAY,
    );
    expect(rows.map((r) => [r.version.id, r.assessed, r.counts.breached])).toEqual([
      ["c", 2, 1],
      ["a", 1, 0],
      ["b", 0, 0],
    ]);
  });

  it("lists only precepts on the list that month, or reviewed in it", () => {
    const rows = preceptTallies(
      [
        version("later", { effectiveFrom: "2026-12-24" }),
        version("gone", { retiredOn: "2026-12-01" }),
        version("removed", { retiredOn: "2026-12-10" }),
        version("cancelled", { effectiveFrom: "2026-12-02", retiredOn: "2026-12-02" }),
      ],
      [],
      TODAY,
      TODAY,
    );
    expect(rows.map((r) => r.version.id)).toEqual(["removed"]);
  });

  it("follows all precepts or one over six months, across a new year", () => {
    expect(monthsUntil("2027-02-14")).toEqual([
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
      "2027-01-01",
      "2027-02-01",
    ]);
    const reviews = [
      assessment("a", "2026-12-31", "breached"),
      assessment("b", "2026-12-31"),
      assessment("a", "2027-01-01"),
      assessment("a", "2026-08-31"),
    ];
    const assessed = (id: string | null) =>
      monthTallies(reviews, "2027-02-14", id).map((m) => m.assessed);
    expect(assessed(null)).toEqual([0, 0, 0, 2, 1, 0]);
    expect(assessed("a")).toEqual([0, 0, 0, 1, 1, 0]);
  });

  it.each([1, 5, 8])("has an example in which %i precepts are kept more and more", (count) => {
    const list = Array.from({ length: count }, (_, i) => version(String(i), { position: i + 1 }));
    const kept = monthTallies(exampleHistory(list, TODAY), TODAY, null).map(keptPercent);
    expect(kept).not.toContain(null);
    expect(kept[0]).toBeLessThan(kept[5] ?? 0);
  });
});
