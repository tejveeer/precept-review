import { describe, expect, it } from "vitest";
import { exportHistory } from "../src";
import { assessment, version } from "./helpers";

const HEADER = "Date,Precept,Boundary,Status,Observation,Precept first day,Precept last day";
const lines = (file: string) => file.replace("\uFEFF", "").split("\r\n").slice(0, -1);

describe("exportHistory", () => {
  it("lists every review, oldest first and then in the user's order", () => {
    const versions = [
      version("b", { position: 2, title: "Second" }),
      version("a", { position: 1, title: "First", boundary: "At home" }),
    ];
    const assessments = [
      assessment("b", "2026-03-02", "breached", "Late"),
      assessment("b", "2026-03-01", "fragile"),
      assessment("a", "2026-03-02"),
    ];
    expect(lines(exportHistory(versions, assessments))).toEqual([
      HEADER,
      "2026-03-01,Second,,Fragile,,,",
      "2026-03-02,First,At home,Stable,,,",
      "2026-03-02,Second,,Breached,Late,,",
    ]);
  });

  it("keeps the wording each day was reviewed by, and shows the last day a version applied", () => {
    const old = version("old", { preceptId: "p", title: "Before", retiredOn: "2026-03-02" });
    const now = version("now", { preceptId: "p", title: "After", effectiveFrom: "2026-03-02" });
    const file = exportHistory(
      [now, old],
      [assessment("now", "2026-03-02"), assessment("old", "2026-03-01")],
    );
    expect(lines(file)).toEqual([
      HEADER,
      "2026-03-01,Before,,Stable,,,2026-03-01",
      "2026-03-02,After,,Stable,,2026-03-02,",
    ]);
  });

  it("includes precepts never reviewed, with no status, but not ones cancelled before they began", () => {
    const versions = [
      version("new", { effectiveFrom: "2026-03-05" }),
      version("gone", { effectiveFrom: "2026-03-05", retiredOn: "2026-03-05" }),
    ];
    expect(lines(exportHistory(versions, []))).toEqual([HEADER, ",Title new,,,,2026-03-05,"]);
  });

  it("keeps commas, quotes, line breaks and other scripts intact", () => {
    const file = exportHistory(
      [version("a", { title: 'Say "no", kindly' })],
      [assessment("a", "2026-03-01", "stable", "ਸਤਿ\nsecond line")],
    );
    expect(file).toBe(
      `\uFEFF${HEADER}\r\n2026-03-01,"Say ""no"", kindly",,Stable,"ਸਤਿ\nsecond line",,\r\n`,
    );
  });

  it("stops a spreadsheet from running text as a formula", () => {
    const file = exportHistory(
      [version("a", { title: "=1+1" })],
      [assessment("a", "2026-03-01", "stable", "- slept badly")],
    );
    expect(lines(file)[1]).toBe("2026-03-01,'=1+1,,Stable,'- slept badly,,");
  });

  it("refuses to leave out a review whose precept is missing", () => {
    expect(() => exportHistory([], [assessment("a", "2026-03-01")])).toThrow();
  });
});
