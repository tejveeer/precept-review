import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { useAccountState } from "../data/account";
import { explain } from "../data/errors";
import { HAS_LANDING, leaveForLanding } from "../data/landing";
import { signInLocally, signInProblem, signInWithGoogle } from "../data/session";
import { Button, Problem, Stack, Text, useTask } from "../ui/controls";
import { Loading, Screen } from "../ui/screen";

export default function SignIn() {
  return HAS_LANDING ? <ToGoogle /> : <Opening />;
}

/** The landing page's "Sign in" leads straight on to Google, with nothing to press. */
function ToGoogle() {
  const router = useRouter();
  const { state } = useAccountState();
  const hasJournal = state.status === "ready";
  useEffect(() => {
    signInWithGoogle().catch(() => {
      if (hasJournal) router.replace({ pathname: "/settings", params: { reason: "failed" } });
      else leaveForLanding("sign-in-failed");
    });
  }, [hasJournal, router]);
  return <Loading />;
}

/** For phones and `pnpm local`. At precepts.me the landing page takes its place. */
function Opening() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const router = useRouter();
  const { busy, problem, run } = useTask(explain);
  return (
    <Screen>
      <Stack gap={24}>
        <Stack gap={8}>
          <Text variant="name" style={styles.name}>
            Precepts
          </Text>
          <Text>Review each day. See your week at a glance. Signing in is optional.</Text>
        </Stack>
        <Problem message={problem ?? signInProblem(reason)} />
        <Button
          kind="primary"
          label="Start reviewing"
          disabled={busy}
          onPress={() => {
            router.replace("/start");
          }}
        />
        <Button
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
