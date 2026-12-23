import { expect, it } from "vitest";
import { exampleWeek } from "../src";
import { version } from "./helpers";

const TODAY = "2026-12-23";
const MONDAY = "2026-12-21";

it("shows every current precept for a whole week, with one observation to open", () => {
  const { week, pick } = exampleWeek(
    [
      version("a", { effectiveFrom: TODAY }),
      version("b", { effectiveFrom: TODAY, position: 2 }),
      version("gone", { retiredOn: TODAY, position: 3 }),
    ],
    MONDAY,
  );
  expect(week.rows).toHaveLength(2);
  const cells = week.rows.flatMap((row) => row.cells);
  expect(cells).toHaveLength(14);
  expect(cells.every((cell) => !cell.canOpen)).toBe(true);
  expect(pick).toEqual({ versionId: "b", date: "2026-12-22" });
});

it("has nothing to open without precepts", () => {
  expect(exampleWeek([], MONDAY).pick).toBeNull();
});
