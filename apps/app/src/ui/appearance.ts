import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";

export const APPEARANCES = ["light", "dark"] as const;
export type AppearanceChoice = (typeof APPEARANCES)[number];

/** Kept on this device, since a phone and a computer may want different ones. index.html reads it too. */
const KEY = "appearance";

/** Null until someone chooses. Until then the app starts with whichever the device uses. */
let choice: AppearanceChoice | null = null;
const listeners = new Set<() => void>();

function apply(next: AppearanceChoice | null) {
  choice = next;
  // Whatever the system draws, such as scroll bars and date pickers, has to match.
  if (Platform.OS !== "web") Appearance.setColorScheme(next ?? "unspecified");
  // "Only" also asks browsers not to recolour the page themselves.
  else document.documentElement.style.colorScheme = next ? `only ${next}` : "";
  for (const listener of listeners) listener();
}

const known = (value: string | null): AppearanceChoice | null =>
  APPEARANCES.find((one) => one === value) ?? null;

if (Platform.OS === "web") {
  // Read at once, so the first thing drawn is already right.
  try {
    apply(known(localStorage.getItem(KEY)));
  } catch {
    // Storage is blocked: follow the device.
  }
} else {
  AsyncStorage.getItem(KEY).then(
    (value) => {
      if (value) apply(known(value));
    },
    () => undefined,
  );
}

export function chooseAppearance(next: AppearanceChoice) {
  apply(next);
  // If it can't be kept, it still holds until the app closes.
  AsyncStorage.setItem(KEY, next).catch(() => undefined);
}

export function useAppearance(): AppearanceChoice {
  const device = useColorScheme() === "dark" ? "dark" : "light";
  const chosen = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => choice,
  );
  return chosen ?? device;
}
