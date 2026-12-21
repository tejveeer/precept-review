import { describe, expect, it } from "vitest";
import { changePreceptsOperations, editEntry, planDaySave, saveDayEntries } from "../src";
import { version } from "./helpers";

describe("database requests", () => {
  it("send what the user saw beside what they entered", () => {
    const saved = { a: { status: "fragile" as const, observation: "late" } };
    let draft = editEntry({}, saved, "a", { status: "stable" });
    draft = editEntry(draft, saved, "b", { status: "breached" });
    const plan = planDaySave(draft, saved);
    if (!plan.ok) throw new Error("Expected a plan");
    expect(saveDayEntries(plan.writes, draft)).toEqual([
      {
        version_id: "a",
        status: "stable",
        observation: "late",
        expected_status: "fragile",
        expected_observation: "late",
      },
      {
        version_id: "b",
        status: "breached",
        observation: null,
        expected_status: null,
        expected_observation: "",
      },
    ]);
  });

  it("carry each operation's own fields", () => {
    const text = { title: "New", boundary: null };
    const day = "2026-12-21";
    const expected = { title: "Title a", boundary: null, effective_from: null, retired_on: null };
    const target = { version_id: "a", expected };
    expect(
      changePreceptsOperations(
        [
          { type: "create", ...text, effectiveFrom: day },
          { type: "update", versionId: "a", ...text },
          { type: "replace", versionId: "a", ...text, effectiveFrom: day, moveAssessments: true },
          { type: "retire", versionId: "a", retiredOn: day },
          { type: "cancel", versionId: "a", reopenVersionId: "b" },
        ],
        [version("a")],
      ),
    ).toEqual([
      { type: "create", ...text, effective_from: day },
      { type: "update", ...target, ...text },
      { type: "replace", ...target, ...text, effective_from: day, move_assessments: true },
      { type: "retire", ...target, retired_on: day },
      { type: "cancel", ...target, reopen_version_id: "b" },
    ]);
  });
});
