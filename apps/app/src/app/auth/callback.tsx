import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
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
  useEffect(() => {
    const params =
      direct ?? new URLSearchParams({ ...(code && { code }), ...(error && { error }) });
    finishSignIn(params).catch(() => {
      const cancelled = params.get("error") === "access_denied";
      if (HAS_LANDING) leaveForLanding(cancelled ? "signed-out" : "sign-in-failed");
      else
        router.replace({
          pathname: "/sign-in",
          params: { reason: cancelled ? "cancelled" : "failed" },
        });
    });
  }, [code, direct, error, router]);
  return <Loading />;
}
