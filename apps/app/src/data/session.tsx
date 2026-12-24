import type { Session } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { deleteMyAccount } from "./api";
import { AppError } from "./errors";
import { canAskGoogleDirectly, finishWithGoogle, googleAddress } from "./google";
import { forgetJournal } from "./journal";
import { rememberDeleted } from "./landing";
import { supabase } from "./supabase";

/** Undefined while the saved session is being read, null when signed out. */
const SessionContext = createContext<Session | null | undefined>(undefined);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "SIGNED_OUT") void forgetJournal();
      setSession(next);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, []);
  return <SessionContext value={session}>{children}</SessionContext>;
}

export const useSession = () => use(SessionContext);

/** Supabase accepts only addresses on its own list, so this must match one exactly. */
const callbackUrl = () =>
  Platform.OS === "web"
    ? `${window.location.origin}/auth/callback`
    : Linking.createURL("auth/callback");

/** Opens Google. On the web this leaves the page, and the callback screen finishes signing in. */
export async function signInWithGoogle(): Promise<void> {
  if (Platform.OS === "web" && canAskGoogleDirectly()) {
    window.location.replace(await googleAddress());
    return;
  }
  const redirectTo = callbackUrl();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) throw error;
  if (Platform.OS === "web") {
    // In place of this page, so that going back from Google doesn't open Google again.
    window.location.replace(data.url);
    return;
  }
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type === "success") await finishSignIn(new URL(result.url).searchParams);
}

/** Why someone came back without being signed in. Never shows text taken from the address itself. */
export const SIGN_IN_PROBLEMS = {
  cancelled: "Sign-in was cancelled.",
  failed: "Google sign-in didn’t work. Try again.",
} as const;

export const signInProblem = (reason: string | undefined): string | null =>
  reason === "cancelled" || reason === "failed" ? SIGN_IN_PROBLEMS[reason] : null;

/** One made-up account for `pnpm local`. Hosted databases accept only Google. */
export async function signInLocally(): Promise<void> {
  const tester = { email: "tester@example.test", password: "only-on-this-computer" };
  const { error } = await supabase.auth.signInWithPassword(tester);
  if (!error) return;
  const { error: failed } = await supabase.auth.signUp(tester);
  if (failed) throw failed;
}

/** For every place inside the app that offers to sign in. */
export const signIn = process.env.EXPO_PUBLIC_LOCAL ? signInLocally : signInWithGoogle;

let finishing: { answer: string; done: Promise<void> } | undefined;

/** Completes a sign-in from the address Google sent the user back to. */
export function finishSignIn(params: URLSearchParams): Promise<void> {
  const code = params.get("code");
  const answer = code ?? params.get("id_token");
  if (!answer) {
    const cancelled = params.get("error") === "access_denied";
    return Promise.reject(
      new AppError(cancelled ? SIGN_IN_PROBLEMS.cancelled : SIGN_IN_PROBLEMS.failed),
    );
  }
  // An answer works once, and a screen can run its effects twice.
  if (finishing?.answer !== answer)
    finishing = { answer, done: code ? exchange(code) : finishWithGoogle(params) };
  return finishing.done;
}

async function exchange(code: string): Promise<void> {
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw new AppError("That sign-in link has expired. Try again.");
}

/** Signs out on this device only. */
export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw error;
  await forgetJournal();
}

/** Deletes the account, then forgets it on this device. Trying again after a failure is safe. */
export async function deleteAccount(): Promise<void> {
  await deleteMyAccount();
  rememberDeleted();
  await signOut();
}
