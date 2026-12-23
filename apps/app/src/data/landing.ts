import { Platform } from "react-native";

/**
 * Whether the landing page stands in front of the app, as it does at precepts.me. Phones and
 * `pnpm local` have none, so they open on a sign-in screen of their own.
 */
export const HAS_LANDING =
  Platform.OS === "web" && process.env.NODE_ENV === "production" && !process.env.EXPO_PUBLIC_LOCAL;

let deleted = false;
/** Someone whose account is gone is told so where they leave to, in place of the landing page. */
export const rememberDeleted = () => {
  deleted = true;
};

/**
 * Leaves the app for the landing page. It says why, because the landing page otherwise sends anyone
 * with a saved session back here, and the two would pass a session that can't be renewed to and fro.
 */
export function leaveForLanding(why: "signed-out" | "sign-in-failed" = "signed-out"): void {
  window.location.replace(deleted ? "/delete-account?done" : `/?${why}`);
}
