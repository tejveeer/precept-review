import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { explain } from "../data/errors";
import { signInLocally, signInWithGoogle } from "../data/session";
import { Button, Problem, Stack, Text, useTask } from "../ui/controls";
import { Screen } from "../ui/screen";

/** Why the user was sent back here. Never shows text taken from the address itself. */
const REASONS: Record<string, string> = {
  cancelled: "Sign-in was cancelled.",
  failed: "Google sign-in didn’t work. Try again.",
};

export default function SignIn() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { busy, problem, run } = useTask(explain);
  return (
    <Screen>
      <Stack gap={24}>
        <Stack gap={20}>
          <View>
            <Text variant="title">Precept review</Text>
            <Text variant="heading" role="none" aria-level={undefined}>
              A daily review of the precepts you keep
            </Text>
          </View>
          <Text>
            Review each day, then see your whole week at a glance. Start with the five Buddhist
            precepts, and change them or add your own. Free, with no ads, streaks or scores.
          </Text>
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
        <Text variant="small" muted>
          Your email address is kept to identify your account. Your name and photo are not.
        </Text>
      </Stack>
    </Screen>
  );
}
