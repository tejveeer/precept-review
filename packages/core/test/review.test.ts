import { describe, expect, it } from "vitest";
import {
  currentEntry,
  editEntry,
  LIMITS,
  markAllStable,
  planDaySave,
  pressStatus,
  rebaseDraft,
  savedDay,
  summarizeDay,
  type SavedDay,
} from "../src";
import { assessment } from "./helpers";

const DAY = "2026-12-21";
const saved: SavedDay = savedDay(
  [
    assessment("a", DAY, "fragile", "humming"),
    assessment("b", DAY),
    assessment("c", "2026-12-20", "breached"),
  ],
  DAY,
);

describe("drafts", () => {
  it("reads only the chosen day, and never infers a status", () => {
    expect(Object.keys(saved)).toEqual(["a", "b"]);
    expect(currentEntry({}, saved, "c")).toEqual({ status: null, observation: "" });
  });

  it("forgets an entry that returns to what was saved", () => {
    const draft = editEntry({}, saved, "a", { observation: "humming!" });
    expect(currentEntry(draft, saved, "a").status).toBe("fragile");
    expect(editEntry(draft, saved, "a", { observation: "humming" })).toEqual({});
  });

  it("clears a pressed status only while nothing is saved for it", () => {
    const fresh = pressStatus({}, saved, "c", "stable");
    expect(currentEntry(fresh, saved, "c").status).toBe("stable");
    expect(pressStatus(fresh, saved, "c", "stable")).toEqual({});
    expect(pressStatus({}, saved, "b", "stable")).toEqual({});
    expect(currentEntry(pressStatus({}, saved, "b", "breached"), saved, "b").status).toBe(
      "breached",
    );
  });

  it("marks all stable without saving or losing observations", () => {
    const draft = markAllStable({}, saved, ["a", "b", "c"]);
    expect(currentEntry(draft, saved, "a")).toEqual({ status: "stable", observation: "humming" });
    expect(Object.keys(draft)).toEqual(["a", "c"]);
    expect(summarizeDay(draft, saved, ["a", "b", "c"])).toEqual({ unsaved: 2, notAssessed: 1 });
  });
});

describe("saving a day", () => {
  it("writes only what changed, with trimmed observations", () => {
    const draft = editEntry(pressStatus({}, saved, "c", "fragile"), saved, "c", {
      observation: "  late ",
    });
    expect(planDaySave(draft, saved)).toEqual({
      ok: true,
      writes: [{ versionId: "c", status: "fragile", observation: "late" }],
    });
  });

  it("clears an observation, and skips changes that are only spaces", () => {
    const cleared = editEntry({}, saved, "a", { observation: "" });
    expect(planDaySave(cleared, saved)).toEqual({
      ok: true,
      writes: [{ versionId: "a", status: "fragile", observation: null }],
    });
    let spaces = editEntry({}, saved, "a", { observation: "humming " });
    spaces = editEntry(spaces, saved, "c", { observation: " " });
    expect(planDaySave(spaces, saved)).toEqual({ ok: true, writes: [] });
  });

  it("needs a status for every observation", () => {
    const draft = editEntry({}, saved, "c", { observation: "late" });
    expect(planDaySave(draft, saved)).toEqual({
      ok: false,
      problem: "status_missing",
      versionIds: ["c"],
    });
  });

  it("limits observation length", () => {
    const draft = editEntry({}, saved, "a", { observation: "x".repeat(LIMITS.observation + 1) });
    expect(planDaySave(draft, saved)).toMatchObject({ problem: "observation_too_long" });
  });

  it("saves nothing after a change elsewhere, then saves on the second try", () => {
    let draft = editEntry({}, saved, "a", { observation: "mine" });
    draft = pressStatus(draft, saved, "b", "fragile");
    const latest: SavedDay = { ...saved, a: { status: "breached", observation: "theirs" } };
    const first = planDaySave(draft, latest);
    if (first.ok || first.problem !== "changed_elsewhere") throw new Error("Expected a conflict");
    expect(first.versionIds).toEqual(["a"]);
    // The untouched status takes the newer value; the edited observation is kept.
    expect(currentEntry(first.draft, latest, "a")).toEqual({
      status: "breached",
      observation: "mine",
    });
    expect(planDaySave(first.draft, latest)).toEqual({
      ok: true,
      writes: [
        { versionId: "a", status: "breached", observation: "mine" },
        { versionId: "b", status: "fragile", observation: null },
      ],
    });
  });

  it("drops an edit that already matches the newer value", () => {
    const draft = pressStatus({}, saved, "b", "fragile");
    expect(rebaseDraft(draft, { ...saved, b: { status: "fragile", observation: "" } })).toEqual({});
  });
});
