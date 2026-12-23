import { useLocalSearchParams } from "expo-router";
import { StyleSheet } from "react-native";
import { explain } from "../data/errors";
import { signInLocally, signInWithGoogle } from "../data/session";
import { Button, Problem, Stack, Text, useTask } from "../ui/controls";
import { Screen } from "../ui/screen";

/** Why the user was sent back here. Never shows text taken from the address itself. */
const REASONS: Record<string, string> = {
  cancelled: "Sign-in was cancelled.",
  failed: "Google sign-in didn’t work. Try again.",
};

/** For phones and `pnpm local`. At precepts.me the landing page takes its place. */
export default function SignIn() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { busy, problem, run } = useTask(explain);
  return (
    <Screen>
      <Stack gap={24}>
        <Stack gap={8}>
          <Text variant="name" style={styles.name}>
            Precepts
          </Text>
          <Text>Review each day. See your week at a glance.</Text>
        </Stack>
        <Problem message={problem ?? (reason ? (REASONS[reason] ?? null) : null)} />
        <Button
          kind="primary"
          label={busy ? "Opening Google…" : "Continue with Google"}
          disabled={busy}
          onPress={() => {
            run(signInWithGoogle);
          }}
        />
        {process.env.EXPO_PUBLIC_LOCAL ? (
          <Button
            label="Continue as a local tester"
            disabled={busy}
            onPress={() => {
              run(signInLocally);
            }}
          />
        ) : null}
      </Stack>
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 52, lineHeight: 60, letterSpacing: -1.4 },
});
