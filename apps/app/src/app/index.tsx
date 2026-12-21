import { Redirect } from "expo-router";
import { needsFirstRun, useAccountState } from "../data/account";

/** Sends everyone to the right place. Signed-in users open on Day. */
export default function Home() {
  const { state } = useAccountState();
  if (state.status !== "ready") return <Redirect href="/sign-in" />;
  return <Redirect href={needsFirstRun(state.account) ? "/welcome" : "/day"} />;
}
