import { useState } from "react";
import { useAccountState } from "../data/account";
import { explain } from "../data/errors";
import { signOut } from "../data/session";
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "./controls";
import { Screen } from "./screen";

/** Asks for the journal key, once on each device. */
export function Unlock() {
  const { unlock, eraseData } = useAccountState();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [journalKey, setJournalKey] = useState("");
  const [lost, setLost] = useState(false);
  const open = () => {
    if (journalKey) run(() => unlock(journalKey));
  };
  return (
    <Screen>
      <Stack gap={24}>
        <Stack gap={8}>
          <Text variant="title">Your journal is encrypted</Text>
          <Text>Enter your key to open it on this device. It stays here until you sign out.</Text>
        </Stack>
        <Field
          label="Your key"
          value={journalKey}
          editable={!busy}
          autoFocus
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          onChangeText={(text) => {
            setProblem(null);
            setJournalKey(text);
          }}
          onSubmitEditing={open}
        />
        <Problem message={problem} />
        <Button
          kind="primary"
          label={busy && !lost ? "Opening…" : "Open journal"}
          disabled={busy || !journalKey}
          onPress={open}
        />
        {lost ? (
          <Notice>
            <Text>
              We never received your key, so we can’t recover it. Without it, the only way on is to
              start over. That permanently deletes all your precepts and reviews.
            </Text>
            <Button
              label={busy ? "Erasing…" : "Erase everything and start over"}
              disabled={busy}
              onPress={() => {
                run(eraseData);
              }}
            />
            <Button
              kind="quiet"
              label="Keep my journal"
              disabled={busy}
              onPress={() => {
                setLost(false);
              }}
            />
          </Notice>
        ) : (
          <Button
            kind="quiet"
            label="I lost my key"
            disabled={busy}
            onPress={() => {
              setLost(true);
            }}
          />
        )}
        <Button
          kind="quiet"
          label="Sign out"
          disabled={busy}
          onPress={() => {
            run(signOut);
          }}
        />
      </Stack>
    </Screen>
  );
}
