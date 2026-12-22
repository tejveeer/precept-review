import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";

export const APPEARANCES = ["device", "light", "dark"] as const;
export type AppearanceChoice = (typeof APPEARANCES)[number];

/** Kept on this device, since a phone and a computer may want different ones. index.html reads it too. */
const KEY = "appearance";

let choice: AppearanceChoice = "device";
const listeners = new Set<() => void>();

function apply(next: AppearanceChoice) {
  choice = next;
  // Whatever the system draws, such as scroll bars and date pickers, has to match.
  if (Platform.OS === "web")
    document.documentElement.style.colorScheme = next === "device" ? "" : next;
  else Appearance.setColorScheme(next === "device" ? "unspecified" : next);
  for (const listener of listeners) listener();
}

const known = (value: string | null): AppearanceChoice =>
  APPEARANCES.find((one) => one === value) ?? "device";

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

export const useAppearance = (): AppearanceChoice =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => choice,
  );

export function useDark(): boolean {
  const device = useColorScheme();
  const chosen = useAppearance();
  return (chosen === "device" ? device : chosen) === "dark";
}
