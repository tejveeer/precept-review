import { describe, expect, it } from "vitest";
import { buildMonth, monthDates, type Status } from "../src";
import { assessment, version } from "./helpers";

const TODAY = "2026-12-23"; // A Wednesday
const two = [version("a"), version("b", { position: 2 })];
const day = (month: ReturnType<typeof buildMonth>, date: string) =>
  month.weeks.flat().find((d) => d?.date === date);
/** The state of a day with two precepts. Null is a precept that wasn't assessed. */
const state = (a: Status | null, b: Status | null, date = "2026-12-22") =>
  day(
    buildMonth(
      two,
      [...(a ? [assessment("a", date, a)] : []), ...(b ? [assessment("b", date, b)] : [])],
      TODAY,
      TODAY,
    ),
    date,
  )?.state;

describe("month calendar", () => {
  it("lays out whole weeks from Monday, with only the month's own days", () => {
    const { weeks } = buildMonth(two, [], TODAY, TODAY);
    expect(weeks.map((week) => week.map((d) => d?.date.slice(8) ?? ""))).toEqual([
      ["", "01", "02", "03", "04", "05", "06"],
      ["07", "08", "09", "10", "11", "12", "13"],
      ["14", "15", "16", "17", "18", "19", "20"],
      ["21", "22", "23", "24", "25", "26", "27"],
      ["28", "29", "30", "31", "", "", ""],
    ]);
    expect(monthDates("2028-02-10")).toHaveLength(29);
    expect(monthDates("2026-02-28")).toHaveLength(28);
  });

  it("gives a day the most serious status any of its precepts has", () => {
    expect(state("stable", "stable")).toBe("stable");
    expect(state("stable", "fragile")).toBe("fragile");
    expect(state("fragile", "breached")).toBe("breached");
    expect(state("breached", "stable")).toBe("breached");
  });

  it("never takes a gap for Stable", () => {
    expect(state("stable", null)).toBe("not_assessed");
    expect(state(null, null)).toBe("not_assessed");
    expect(state(null, "fragile")).toBe("fragile");
    expect(state("breached", null)).toBe("breached");
    const partly = buildMonth(two, [assessment("a", "2026-12-22")], TODAY, TODAY);
    expect(day(partly, "2026-12-22")).toMatchObject({ assessed: 1, total: 2 });
  });

  it("tells apart future days and days with nothing on the list", () => {
    const from = version("a", { effectiveFrom: "2026-12-20" });
    const month = buildMonth([from], [], TODAY, TODAY);
    expect(day(month, "2026-12-19")?.state).toBe("not_in_effect");
    expect(day(month, "2026-12-23")?.state).toBe("not_assessed");
    expect(day(month, "2026-12-24")?.state).toBe("not_yet_due");
  });

  it("asks only for the precepts on the list that day, and keeps removed ones that were assessed", () => {
    const removed = version("b", { position: 2, retiredOn: "2026-12-22" });
    const month = buildMonth(
      [version("a"), removed],
      [
        assessment("a", "2026-12-21"),
        assessment("a", "2026-12-22"),
        assessment("a", "2026-12-23"),
        assessment("b", "2026-12-23", "fragile"),
      ],
      TODAY,
      TODAY,
    );
    expect(day(month, "2026-12-21")?.state).toBe("not_assessed");
    expect(day(month, "2026-12-22")?.state).toBe("stable");
    expect(day(month, "2026-12-23")?.state).toBe("fragile");
  });

  it("counts days in the month only", () => {
    const month = buildMonth(
      [version("a")],
      [
        assessment("a", "2026-11-30"),
        assessment("a", "2026-12-01"),
        assessment("a", "2026-12-02", "breached"),
        assessment("a", "2027-01-01"),
      ],
      TODAY,
      TODAY,
    );
    expect(month.counts).toEqual({ stable: 1, fragile: 0, breached: 1 });
  });
});
