import { supabase } from "./supabase";

/**
 * Signing in with Google from the app's own address, on the web. Google names the address it
 * returns to, so people see precepts.me there. Through Supabase they would see its address instead.
 */

/** Public: it is in the address of every sign-in. Without it, sign-in goes through Supabase. */
const CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
/** The only address Google has on its list. */
const HOME = "https://precepts.me";
const CALLBACK = `${HOME}/auth/callback`;
const KEPT = "google-sign-in";

export const canAskGoogleDirectly = () => !!CLIENT_ID && window.location.origin === HOME;

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** The address that asks Google who this is. What proves the answer is ours stays in this tab. */
export async function googleAddress(): Promise<string> {
  const state = random();
  const nonce = random();
  sessionStorage.setItem(KEPT, JSON.stringify({ state, nonce }));
  const hashed = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
  const asked = new URLSearchParams({
    client_id: CLIENT_ID ?? "",
    redirect_uri: CALLBACK,
    response_type: "id_token",
    scope: "openid email",
    state,
    nonce: hex(new Uint8Array(hashed)),
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${asked.toString()}`;
}

/** Google's answer, from the part of the address after #, which no server sees. */
export const googleAnswer = (hash: string): URLSearchParams | null => {
  const answer = new URLSearchParams(hash.replace(/^#/, ""));
  return answer.has("id_token") || answer.has("error") ? answer : null;
};

/** Signs in with the answer, if this tab asked for it. Supabase checks that Google signed it. */
export async function finishWithGoogle(answer: URLSearchParams): Promise<void> {
  const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as {
    state: string;
    nonce: string;
  } | null;
  sessionStorage.removeItem(KEPT);
  const token = answer.get("id_token");
  if (!kept || !token || answer.get("state") !== kept.state)
    throw new Error("Not an answer to this tab");
  const { error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token,
    nonce: kept.nonce,
  });
  if (error) throw error;
}
