import { describe, expect, it } from "vitest";
import { exampleMonth, exampleWeek } from "../src";
import { version } from "./helpers";

const MONDAY = "2026-12-21";
const list = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    version(String(i), { position: i + 1, effectiveFrom: "2026-12-23" }),
  );

describe("example for the tour", () => {
  it.each([1, 5, 8])("fills a week and a month of %i precepts", (count) => {
    const { week, square, day, precept } = exampleWeek(list(count), MONDAY);
    expect(week.rows.map((r) => r.version.title)).toEqual(list(count).map((v) => v.title));
    expect(week.rows.every((r) => r.assessed === 6)).toBe(true);
    const row = week.rows.find((r) => r.version.id === precept?.versionId);
    expect(row?.cells.find((c) => c.date === square?.date)?.observation).toBeTruthy();
    // A whole precept has more to read than one square.
    expect(row?.cells.filter((c) => c.observation).length).toBeGreaterThan(1);

    const noted = week.rows.flatMap((r) => r.cells.filter((c) => c.observation));
    expect(noted.some((c) => c.date === day?.date)).toBe(true);

    const { counts } = exampleMonth(list(count), MONDAY);
    expect(Object.values(counts).every((n) => n > 0)).toBe(true);
  });

  it("offers no day to open, because none of it is saved", () => {
    const { week } = exampleWeek(list(5), MONDAY);
    expect(week.rows.some((r) => r.cells.some((c) => c.canOpen))).toBe(false);
  });

  it("leaves out precepts that were removed", () => {
    const { week } = exampleWeek([...list(2), version("gone", { retiredOn: MONDAY })], MONDAY);
    expect(week.rows).toHaveLength(2);
  });

  it("is empty without precepts", () => {
    expect(exampleWeek([], MONDAY)).toMatchObject({ square: null, day: null, precept: null });
    expect(exampleMonth([], MONDAY).counts).toEqual({ stable: 0, fragile: 0, breached: 0 });
  });
});
