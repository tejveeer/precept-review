import { JOURNAL_KEY_MIN, journalKeyProblem } from "@precept-review/core/journal-lock";
import { useState } from "react";
import { Button, Field, Problem, Stack, Text } from "./controls";

/** Where someone writes a new journal key, twice, in the first run and in Settings. */
export function JournalKeyForm({
  name = "Your key",
  label,
  busy = false,
  onDone,
}: {
  /** What the key is called, such as a new one in place of another. */
  name?: string;
  label: string;
  busy?: boolean;
  onDone: (journalKey: string) => void;
}) {
  const [first, setFirst] = useState("");
  const [again, setAgain] = useState("");
  const [shown, setShown] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const done = () => {
    const weak = journalKeyProblem(first);
    if (weak === "too_short") setProblem(`A key needs at least ${JOURNAL_KEY_MIN} characters.`);
    else if (weak) setProblem("That key would be easy to guess. A few unrelated words work well.");
    else if (first !== again) setProblem("The two keys aren’t the same.");
    else onDone(first);
  };
  const field = (title: string, value: string, change: (text: string) => void) => (
    <Field
      label={title}
      value={value}
      editable={!busy}
      secureTextEntry={!shown}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      autoComplete="new-password"
      onChangeText={(text) => {
        setProblem(null);
        change(text);
      }}
      onSubmitEditing={done}
    />
  );
  return (
    <Stack>
      {field(name, first, setFirst)}
      {field(`${name} again`, again, setAgain)}
      <Button
        kind="quiet"
        label={shown ? "Hide key" : "Show key"}
        onPress={() => {
          setShown(!shown);
        }}
      />
      <Text variant="label">
        If the key is lost, the journal is lost too. We never receive it, so we can’t recover it.
      </Text>
      <Problem message={problem} />
      <Button
        kind="primary"
        label={busy ? "Saving…" : label}
        disabled={busy || !first || !again}
        onPress={done}
      />
    </Stack>
  );
}
