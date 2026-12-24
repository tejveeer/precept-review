import { Slot } from "expo-router";
import { View } from "react-native";
import { useAccount } from "../../../data/account";
import { explain } from "../../../data/errors";
import { signIn } from "../../../data/session";
import { Button, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { SQUARE_GIVE } from "../../../ui/press";
import { RequestsProvider } from "../../../ui/requests-state";
import { PageTitle, Screen } from "../../../ui/screen";
import { TourTarget } from "../../../ui/tour";

/** The list and each request's page share what is loaded, so the list is as it was on the way back. */
export default function MetaLayout() {
  const { local } = useAccount();
  if (local) return <SignInFirst />;
  return (
    <RequestsProvider>
      <Slot />
    </RequestsProvider>
  );
}

/** What people share here belongs to an account, so it takes one. */
function SignInFirst() {
  const { busy, problem, run } = useTask(explain);
  return (
    <Screen underHeader>
      <Stack gap={32}>
        <View>
          <PageTitle>Meta</PageTitle>
          <Text muted>What’s changing in this app, and what people ask for.</Text>
        </View>
        <TourTarget name="requests">
          <Stack>
            <Text>
              Requests and comments are shared between people who are signed in. Sign in to see
              them, or to make your own.
            </Text>
            <Problem message={problem} />
            <Button
              give={SQUARE_GIVE}
              kind="primary"
              label={busy ? "Opening Google…" : "Sign in with Google"}
              disabled={busy}
              onPress={() => {
                run(signIn);
              }}
            />
          </Stack>
        </TourTarget>
      </Stack>
    </Screen>
  );
}
