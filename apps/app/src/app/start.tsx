import { Redirect } from "expo-router";
import { useEffect } from "react";
import { HAS_LANDING, leaveForLanding } from "../data/landing";
import { signInWithGoogle } from "../data/session";
import { Loading } from "../ui/screen";

/** Where the landing page's buttons lead: straight on to Google, with nothing to press. */
export default function Start() {
  useEffect(() => {
    if (HAS_LANDING)
      signInWithGoogle().catch(() => {
        leaveForLanding("sign-in-failed");
      });
  }, []);
  return HAS_LANDING ? <Loading /> : <Redirect href="/sign-in" />;
}
