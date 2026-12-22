import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  useFonts,
} from "@expo-google-fonts/instrument-sans";
import { Stack as Routes } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountProvider, needsFirstRun, useAccountState } from "../data/account";
import { explain } from "../data/errors";
import { watchForCrashes } from "../data/report";
import { SessionProvider, signOut } from "../data/session";
import { Button, Problem, Stack, Text, useTask } from "../ui/controls";
import { Loading, Screen } from "../ui/screen";

watchForCrashes();

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
  });
  return (
    <GestureHandlerRootView>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <SessionProvider>
          <AccountProvider>{loaded || failed ? <Navigation /> : <Loading />}</AccountProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Navigation() {
  const { state } = useAccountState();
  if (state.status === "loading") return <Loading />;
  if (state.status === "failed") return <LoadFailed message={state.message} />;
  const signedOut = state.status === "signed_out";
  const firstRun = state.status === "ready" && needsFirstRun(state.account);
  return (
    <Routes screenOptions={{ headerShown: false }}>
      <Routes.Screen name="index" />
      <Routes.Protected guard={signedOut}>
        <Routes.Screen name="sign-in" />
        <Routes.Screen name="auth/callback" />
      </Routes.Protected>
      <Routes.Protected guard={firstRun}>
        <Routes.Screen name="welcome" />
      </Routes.Protected>
      <Routes.Protected guard={!signedOut && !firstRun}>
        <Routes.Screen name="(main)" />
      </Routes.Protected>
    </Routes>
  );
}

function LoadFailed({ message }: { message: string }) {
  const { reload } = useAccountState();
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
        <Button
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
