import { expect, it } from "vitest";
import { EIGHT_PRECEPTS, FIVE_PRECEPTS, planChanges } from "../src";

it.each([
  ["five", 5, FIVE_PRECEPTS],
  ["eight", 8, EIGHT_PRECEPTS],
] as const)("the %s precepts can be saved as they are, in order", (_name, count, precepts) => {
  const plan = planChanges({
    versions: [],
    assessments: [],
    today: "2026-12-21",
    edits: precepts.map((p) => ({ type: "add", ...p })),
  });
  if (!plan.ok) throw new Error(plan.problem.type);
  expect(plan.operations).toHaveLength(count);
  expect(plan.operations.map((op) => "title" in op && op.title)).toEqual(
    precepts.map((p) => p.title),
  );
});
