import { CannotUnlock } from "@precept-review/core/journal-lock";
import { isConnectionProblem, reportError } from "./report";

/** A problem worth showing as is. Anything else gets a general message. */
export class AppError extends Error {}

const LOCK_CHANGED =
  "Your journal was locked or unlocked on another device. Reload the page to continue.";

const MESSAGES: Record<string, string> = {
  stale: "Something changed on another device. The latest version is shown now, so try again.",
  title_taken: "You already have a precept with that title.",
  not_in_effect: "A precept changed on another device. The latest list is shown now.",
  future_day: "That day hasn’t started yet in your time zone.",
  request_changed: "That request changed in the meantime. The latest list is shown now.",
  too_many_requests: "You can make ten requests a day. Try again tomorrow.",
  too_many_comments: "You can write thirty comments a day. Try again tomorrow.",
  too_many_images: "You can attach fifteen images a day. Try again tomorrow.",
  lock_changed: LOCK_CHANGED,
  journal_locked: LOCK_CHANGED,
  journal_not_locked: LOCK_CHANGED,
  invalid_timezone: "That time zone isn’t available. Choose another one.",
};

/** What to tell the user. Anything unexpected is also counted for the admin page. */
export function explain(error: unknown): string {
  if (error instanceof AppError) return error.message;
  const { message = "", code = "" } = (error ?? {}) as { message?: string; code?: string };
  if (error instanceof CannotUnlock) {
    reportError(error);
    return "Part of your journal couldn’t be unlocked. Nothing was changed.";
  }
  const known = MESSAGES[message];
  if (known) return known;
  if (isConnectionProblem(error))
    return "Couldn’t connect. Check your internet connection and try again.";
  if (code === "PGRST301" || code === "PGRST303")
    return "Your sign-in has expired. Sign out, then sign in again.";
  reportError(error);
  return "Something went wrong. Try again.";
}
