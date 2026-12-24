import { Redirect } from "expo-router";
import { useEffect } from "react";
import { useAccountState } from "../data/account";
import { Loading } from "../ui/screen";

/** Where "Start reviewing" leads: straight into the first run, without signing in. */
export default function Start() {
  const { state, startHere } = useAccountState();
  const started = state.status === "ready";
  useEffect(() => {
    if (!started) startHere();
  }, [started, startHere]);
  return started ? <Redirect href="/" /> : <Loading />;
}
