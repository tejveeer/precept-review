import { Platform } from "react-native";
import { supabase } from "./supabase";

/** Which version of the app this is: the start of its commit, or "local". */
export const BUILD = (process.env.EXPO_PUBLIC_BUILD ?? "").slice(0, 7) || "local";

const reported = new Set<string>();

/**
 * Counts an unexpected error for the admin page. Sends a short code, the screen and the app
 * version. Never the message, which could repeat what someone wrote.
 */
export function reportError(error: unknown): void {
  const code = errorCode(error);
  const path = Platform.OS === "web" ? window.location.pathname : "/";
  const place = /^\/[a-z/-]{0,40}$/.test(path) ? path : "/";
  // Once each time the app is opened, so a repeating error cannot flood the database.
  const key = `${code} ${place}`;
  if (reported.has(key)) return;
  reported.add(key);
  void send(code, place);
}

async function send(code: string, place: string): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    // The database takes nothing from signed-out visitors.
    if (data.session) await supabase.rpc("report_error", { code, place, build: BUILD });
  } catch {
    // A report that fails must not cause another error.
  }
}

/** Our own database errors are named in the message. Others have a code, or at least a type. */
function errorCode(error: unknown): string {
  const { message, code, name } = (error ?? {}) as Record<string, unknown>;
  if (code === "P0001" && typeof message === "string" && /^[a-z_]{1,40}$/.test(message))
    return message;
  for (const value of [code, name])
    if (typeof value === "string" && /^[A-Za-z0-9_]{1,40}$/.test(value)) return value;
  return "Unknown";
}

export const isConnectionProblem = (error: unknown): boolean =>
  /fetch|network/i.test((error as { message?: string } | null)?.message ?? "");

/** Reports errors that nothing else handled, including screens that fail to draw. */
export function watchForCrashes(): void {
  if (Platform.OS !== "web") return;
  const report = (error: unknown) => {
    if (error instanceof Error && !isConnectionProblem(error)) reportError(error);
  };
  window.addEventListener("error", (event) => {
    report(event.error);
  });
  window.addEventListener("unhandledrejection", (event) => {
    report(event.reason);
  });
}
