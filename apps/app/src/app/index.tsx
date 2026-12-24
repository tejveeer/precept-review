import { Redirect } from "expo-router";
import { needsFirstRun, useAccountState } from "../data/account";

/** Sends everyone to the right place. People with a journal open on Record. */
export default function Home() {
  const { state } = useAccountState();
  if (state.status !== "ready") return <Redirect href="/sign-in" />;
  return <Redirect href={needsFirstRun(state.account) ? "/welcome" : "/record"} />;
}
