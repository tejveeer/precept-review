import {
  HankenGrotesk_400Regular,
  HankenGrotesk_300Light,
  HankenGrotesk_600SemiBold,
  useFonts,
} from "@expo-google-fonts/hanken-grotesk";
import { Stack as Routes, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountProvider, needsFirstRun, useAccountState } from "../data/account";
import { explain } from "../data/errors";
import { HAS_LANDING, leaveForLanding } from "../data/landing";
import { watchForCrashes } from "../data/report";
import { SessionProvider, signOut, useSession } from "../data/session";
import { Button, Problem, Stack, Text, useTask } from "../ui/controls";
import { useTheme } from "../ui/theme";
import { MoveJournal } from "../ui/move-journal";
import { Unlock } from "../ui/unlock";
import { Frame, Loading, Screen } from "../ui/screen";

watchForCrashes();

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    HankenGrotesk_400Regular,
    HankenGrotesk_300Light,
    HankenGrotesk_600SemiBold,
  });
  return (
    <GestureHandlerRootView>
      <SafeAreaProvider>
        {/* The clock sits on the photograph, which is always dark enough for white. */}
        <StatusBar style="light" />
        <SessionProvider>
          <AccountProvider>
            <Frame>{loaded || failed ? <Navigation /> : <Loading />}</Frame>
          </AccountProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Navigation() {
  const theme = useTheme();
  const path = usePathname();
  const { state } = useAccountState();
  if (state.status === "loading") return <Loading />;
  if (state.status === "failed") return <LoadFailed message={state.message} />;
  if (state.status === "locked") return <Unlock />;
  if (state.status === "ready" && state.waiting) return <MoveJournal device={state.waiting} />;
  const signedOut = state.status === "signed_out";
  if (signedOut && HAS_LANDING && !TO_SIGN_IN.includes(path)) return <ToLanding />;
  // Someone with a journal on this device can still sign in.
  const canSignIn = signedOut || state.local;
  const firstRun = state.status === "ready" && needsFirstRun(state.account);
  return (
    <Routes
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}
    >
      {/* Also where a page that is no longer allowed gives way to, such as Settings after signing out. */}
      <Routes.Screen name="index" />
      <Routes.Protected guard={canSignIn} redirectTo="index">
        <Routes.Screen name="sign-in" />
        <Routes.Screen name="start" />
        <Routes.Screen name="auth/callback" />
      </Routes.Protected>
      <Routes.Protected guard={firstRun} redirectTo="index">
        <Routes.Screen name="welcome" options={{ contentStyle: { backgroundColor: "#0b0c0e" } }} />
      </Routes.Protected>
      <Routes.Protected guard={!signedOut && !firstRun} redirectTo="index">
        <Routes.Screen name="(main)" />
      </Routes.Protected>
    </Routes>
  );
}

/** Where the landing page's buttons lead, and where Google returns to. */
const TO_SIGN_IN = ["/start", "/sign-in", "/auth/callback"];

/** Visitors with no journal here belong on the landing page, whatever address they opened. */
function ToLanding() {
  useEffect(() => {
    leaveForLanding();
  }, []);
  return <Loading />;
}

function LoadFailed({ message }: { message: string }) {
  const { reload } = useAccountState();
  const session = useSession();
  const { busy, problem, run } = useTask(explain);
  return (
    <Screen>
      <Stack>
        <Text variant="title">Your precepts didn’t load</Text>
        <Problem message={problem ?? message} />
        <Button
          kind="primary"
          label={busy ? "Loading…" : "Try again"}
          disabled={busy}
          onPress={() => {
            run(reload);
          }}
        />
        {session ? (
          <Button
            label="Sign out"
            disabled={busy}
            onPress={() => {
              run(signOut);
            }}
          />
        ) : null}
      </Stack>
    </Screen>
  );
}
