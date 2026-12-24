import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useAccountState } from "../../data/account";
import { googleAnswer } from "../../data/google";
import { HAS_LANDING, leaveForLanding } from "../../data/landing";
import { finishSignIn } from "../../data/session";
import { Loading } from "../../ui/screen";

/** Where Google returns to. Once signed in, the root layout moves on by itself. */
export default function Callback() {
  const { code, error } = useLocalSearchParams<{ code?: string; error?: string }>();
  // Read once, before the router tidies the address.
  const [direct] = useState(() =>
    Platform.OS === "web" ? googleAnswer(window.location.hash) : null,
  );
  const router = useRouter();
  // Someone with a journal on this device goes back to it.
  const hasJournal = useAccountState().state.status === "ready";
  useEffect(() => {
    const params =
      direct ?? new URLSearchParams({ ...(code && { code }), ...(error && { error }) });
    finishSignIn(params).catch(() => {
      const cancelled = params.get("error") === "access_denied";
      const reason = cancelled ? "cancelled" : "failed";
      if (hasJournal) router.replace({ pathname: "/settings", params: { reason } });
      else if (HAS_LANDING) leaveForLanding(cancelled ? "signed-out" : "sign-in-failed");
      else router.replace({ pathname: "/sign-in", params: { reason } });
    });
  }, [code, direct, error, hasJournal, router]);
  return <Loading />;
}
