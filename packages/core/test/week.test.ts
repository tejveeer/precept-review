import { describe, expect, it } from "vitest";
import { buildWeek } from "../src";
import { assessment, version } from "./helpers";

const TODAY = "2026-12-23"; // A Wednesday
const states = (week: ReturnType<typeof buildWeek>, row = 0) =>
  week.rows[row]?.cells.map((c) => c.state);

describe("week grid", () => {
  it("tells apart missing, future and out-of-effect days", () => {
    const v = version("a", { effectiveFrom: "2026-12-22", retiredOn: "2026-12-26" });
    const week = buildWeek([v], [assessment("a", "2026-12-22", "fragile", "tired")], TODAY, TODAY);
    expect(states(week)).toEqual([
      "not_in_effect",
      "fragile",
      "not_assessed",
      "not_yet_due",
      "not_yet_due",
      "not_in_effect",
      "not_in_effect",
    ]);
    expect(week.rows[0]?.cells.map((c) => c.canOpen)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(week.rows[0]?.cells[1]?.observation).toBe("tired");
    expect(week.rows[0]).toMatchObject({ startsOn: "2026-12-22", lastDay: "2026-12-25" });
  });

  it("counts Stable out of assessed days only", () => {
    const week = buildWeek(
      [version("a"), version("b", { position: 2 })],
      [
        assessment("a", "2026-12-21"),
        assessment("a", "2026-12-22", "breached"),
        assessment("b", "2026-12-21"),
        assessment("a", "2026-12-20"),
        assessment("a", "2026-12-28"),
      ],
      TODAY,
      TODAY,
    );
    expect(week.counts).toEqual({ stable: 2, fragile: 0, breached: 1 });
    expect(week.rows.map((r) => [r.stable, r.assessed])).toEqual([
      [1, 2],
      [1, 1],
    ]);
  });

  it("labels no start or end that falls outside the week", () => {
    const monday = version("a", { effectiveFrom: "2026-12-21", retiredOn: "2026-12-28" });
    const week = buildWeek([monday], [], TODAY, TODAY);
    expect(week.rows[0]).toMatchObject({ startsOn: null, lastDay: null, assessed: 0 });
  });

  it("leaves out versions with nothing to show, but keeps assessed ones", () => {
    const ended = version("a", { retiredOn: "2026-12-14" });
    const cancelled = version("b", { effectiveFrom: "2026-12-22", retiredOn: "2026-12-22" });
    expect(buildWeek([ended, cancelled], [], TODAY, TODAY).rows).toEqual([]);
    const week = buildWeek([ended], [assessment("a", "2026-12-21")], TODAY, TODAY);
    expect(week.rows).toHaveLength(1);
    expect(week.rows[0]?.cells[0]).toMatchObject({ state: "stable", canOpen: true });
  });

  it("shows both versions in the week a precept changes", () => {
    const old = version("a1", { preceptId: "a", retiredOn: "2026-12-23" });
    const next = version("a2", { preceptId: "a", effectiveFrom: "2026-12-23" });
    const week = buildWeek([next, old], [], TODAY, TODAY);
    expect(week.rows.map((r) => r.version.id)).toEqual(["a1", "a2"]);
  });
});
