import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { finishSignIn } from "../../data/session";
import { Loading } from "../../ui/screen";

/** Where Google returns to. Once signed in, the root layout moves on by itself. */
export default function Callback() {
  const { code, error } = useLocalSearchParams<{ code?: string; error?: string }>();
  const router = useRouter();
  useEffect(() => {
    const params = new URLSearchParams({ ...(code && { code }), ...(error && { error }) });
    finishSignIn(params).catch(() => {
      const reason = error === "access_denied" ? "cancelled" : "failed";
      router.replace({ pathname: "/sign-in", params: { reason } });
    });
  }, [code, error, router]);
  return <Loading />;
}
