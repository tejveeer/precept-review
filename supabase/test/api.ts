import {
  changePreceptsOperations,
  planChanges,
  planDaySave,
  saveDayEntries,
  savedDay,
  todayIn,
  type Assessment,
  type DayDraft,
  type PreceptEdit,
  type PreceptVersion,
} from "@precept-review/core";
import { as, type Query } from "./database";

export const today = () => todayIn("America/Toronto");

export const loadVersions = (q: Query) =>
  q<PreceptVersion & Record<string, unknown>>(`
    select v.id, v.precept_id as "preceptId", p.position, v.title, v.boundary,
      v.effective_from as "effectiveFrom", v.retired_on as "retiredOn"
    from public.precept_versions v join public.precepts p on p.id = v.precept_id
    order by v.created_at, v.id`);

export const loadAssessments = (q: Query) =>
  q<Assessment & Record<string, unknown>>(`
    select version_id as "versionId", date, status, observation
    from public.assessments order by date, version_id`);

export const callChange = (user: string, operations: unknown) =>
  as(user, (q) => q("select * from public.change_precepts($1)", [JSON.stringify(operations)]));

export const callSave = (user: string, day: string, entries: unknown) =>
  as(user, (q) => q("select * from public.save_day($1, $2)", [day, JSON.stringify(entries)]));

/** Plans with the shared rules and saves, exactly as the app will. */
export async function change(
  user: string,
  edits: PreceptEdit[],
  applyFrom = today(),
  moveAssessments = false,
): Promise<PreceptVersion[]> {
  const [versions, assessments] = await as(user, async (q) => [
    await loadVersions(q),
    await loadAssessments(q),
  ]);
  const plan = planChanges({
    versions,
    assessments,
    today: today(),
    applyFrom,
    edits,
    moveAssessments,
  });
  if (!plan.ok) throw new Error(`Not allowed: ${plan.problem.type}`);
  await callChange(user, changePreceptsOperations(plan.operations, versions));
  return as(user, loadVersions);
}

export async function saveDraft(user: string, day: string, draft: DayDraft) {
  const latest = savedDay(await as(user, loadAssessments), day);
  const plan = planDaySave(draft, latest);
  if (!plan.ok) throw new Error(`Not allowed: ${plan.problem}`);
  return callSave(user, day, saveDayEntries(plan.writes, draft));
}

/** Adds one precept that starts on a date and returns its version. */
export async function addPrecept(user: string, title: string, from = today()) {
  const versions = await change(user, [{ type: "add", title, boundary: null }], from);
  const added = versions.find((v) => v.title === title && v.retiredOn === null);
  if (!added) throw new Error("Not added");
  return added;
}

export const entry = (versionId: string, status = "stable", observation: string | null = null) => ({
  version_id: versionId,
  status,
  observation,
  expected_status: null,
  expected_observation: null,
});
