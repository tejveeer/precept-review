import { expect, it } from "vitest";
import { FIVE_PRECEPTS, planChanges } from "../src";

it("the five precepts can be saved as they are, in order", () => {
  const plan = planChanges({
    versions: [],
    assessments: [],
    today: "2026-12-21",
    applyFrom: "2026-12-21",
    edits: FIVE_PRECEPTS.map((p) => ({ type: "add", ...p })),
  });
  if (!plan.ok) throw new Error(plan.problem.type);
  expect(plan.operations.map((op) => "title" in op && op.title)).toEqual(
    FIVE_PRECEPTS.map((p) => p.title),
  );
});
