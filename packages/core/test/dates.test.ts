import { describe, expect, it } from "vitest";
import {
  addDays,
  isFutureDay,
  isFutureWeek,
  isPlainDate,
  isTimeZone,
  todayIn,
  weekDates,
  weekStart,
} from "../src";

describe("plain dates", () => {
  it("accepts only real dates", () => {
    expect(isPlainDate("2028-02-29")).toBe(true);
    for (const bad of ["2027-02-29", "2027-13-01", "2027-1-01", "2027-01-01T00:00", "", "today"])
      expect(isPlainDate(bad), bad).toBe(false);
  });

  it("adds days across months, years, leap days and clock changes", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    // Toronto clocks change on these dates.
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
    expect(() => addDays("nope", 1)).toThrow(RangeError);
  });

  it("runs weeks from Monday to Sunday", () => {
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
    expect(weekStart("2026-12-20")).toBe("2026-12-14");
    expect(weekDates("2027-01-01")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("blocks future days and weeks", () => {
    expect(isFutureDay("2026-12-22", "2026-12-21")).toBe(true);
    expect(isFutureDay("2026-12-21", "2026-12-21")).toBe(false);
    expect(isFutureWeek("2026-12-27", "2026-12-21")).toBe(false);
    expect(isFutureWeek("2026-12-28", "2026-12-27")).toBe(true);
  });
});

describe("today", () => {
  it("depends on the user's time zone", () => {
    const now = new Date("2026-12-21T04:30:00Z");
    expect(todayIn("America/Toronto", now)).toBe("2026-12-20");
    expect(todayIn("UTC", now)).toBe("2026-12-21");
    expect(todayIn("Pacific/Kiritimati", now)).toBe("2026-12-21");
    expect(todayIn("Pacific/Kiritimati", new Date("2026-12-21T10:00:00Z"))).toBe("2026-12-22");
  });

  it("changes at local midnight on both sides of daylight saving", () => {
    expect(todayIn("America/Toronto", new Date("2026-07-01T03:59:59Z"))).toBe("2026-06-30");
    expect(todayIn("America/Toronto", new Date("2026-07-01T04:00:00Z"))).toBe("2026-07-01");
    expect(todayIn("America/Toronto", new Date("2026-12-01T04:59:59Z"))).toBe("2026-11-30");
    expect(todayIn("America/Toronto", new Date("2026-12-01T05:00:00Z"))).toBe("2026-12-01");
  });

  it("uses the current moment by default", () => {
    expect(isPlainDate(todayIn("UTC"))).toBe(true);
  });

  it("recognises time zones", () => {
    expect(isTimeZone("America/Toronto")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });
});
