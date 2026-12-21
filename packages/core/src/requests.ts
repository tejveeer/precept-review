import type { PreceptOperation } from "./changes";
import type { PreceptVersion } from "./model";
import type { AssessmentWrite, DayDraft } from "./review";

/** Arguments for the database's `save_day`. Sends what the user saw, so it can spot conflicts. */
export const saveDayEntries = (writes: readonly AssessmentWrite[], draft: DayDraft) =>
  writes.map((write) => {
    const base = draft[write.versionId]?.base;
    return {
      version_id: write.versionId,
      status: write.status,
      observation: write.observation,
      expected_status: base?.status ?? null,
      expected_observation: base?.observation ?? null,
    };
  });

/** Arguments for the database's `change_precepts`. `versions` are those the plan was made from. */
export const changePreceptsOperations = (
  operations: readonly PreceptOperation[],
  versions: readonly PreceptVersion[],
) =>
  operations.map((op) => {
    if (op.type === "create")
      return {
        type: op.type,
        title: op.title,
        boundary: op.boundary,
        effective_from: op.effectiveFrom,
      };
    const seen = versions.find((v) => v.id === op.versionId);
    const target = {
      type: op.type,
      version_id: op.versionId,
      expected: seen && {
        title: seen.title,
        boundary: seen.boundary,
        effective_from: seen.effectiveFrom,
        retired_on: seen.retiredOn,
      },
    };
    switch (op.type) {
      case "update":
        return { ...target, title: op.title, boundary: op.boundary };
      case "replace":
        return {
          ...target,
          title: op.title,
          boundary: op.boundary,
          effective_from: op.effectiveFrom,
          move_assessments: op.moveAssessments,
        };
      case "retire":
        return { ...target, retired_on: op.retiredOn };
      case "cancel":
        return { ...target, reopen_version_id: op.reopenVersionId };
    }
  });
