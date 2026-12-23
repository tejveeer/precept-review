import { LIMITS, type ChangeProblem } from "@precept-review/core";
import { AppError } from "../data/errors";
import type { PreceptText } from "../data/precept-draft";
import { Field, Stack } from "./controls";

/** Where a precept is written, on its own tab and in the first run. */
export function PreceptFields({
  text,
  onChange,
  disabled,
  focus = false,
}: {
  text: PreceptText;
  onChange: (text: PreceptText) => void;
  disabled: boolean;
  focus?: boolean;
}) {
  return (
    <Stack gap={12}>
      <Field
        label="Title"
        value={text.title}
        maxLength={LIMITS.title}
        editable={!disabled}
        autoFocus={focus}
        onChangeText={(title) => {
          onChange({ title, boundary: text.boundary });
        }}
      />
      <Field
        label="Boundary (optional)"
        hint="What does this precept permit and not permit?"
        value={text.boundary}
        maxLength={LIMITS.boundary}
        editable={!disabled}
        multiline
        onChangeText={(boundary) => {
          onChange({ title: text.title, boundary });
        }}
      />
    </Stack>
  );
}

/** Why a list of precepts can't be saved yet, in words. */
export function explainChange(problem: ChangeProblem): AppError {
  switch (problem.type) {
    case "title_missing":
      return new AppError("Enter a title for each precept.");
    case "too_long":
      return new AppError(`Keep each ${problem.field} to ${problem.limit} characters.`);
    case "title_taken":
      return new AppError(`Two precepts would be called “${problem.title}”.`);
    case "not_editable":
      return new AppError("A precept changed on another device. Check it and try again.");
  }
}
