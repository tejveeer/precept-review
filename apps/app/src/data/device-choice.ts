import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

/**
 * One of a few options, kept on this device. It is null until someone chooses. `onChange` runs
 * before anything redraws.
 */
export function deviceChoice<T extends string>(
  key: string,
  options: readonly T[],
  onChange?: (next: T | null) => void,
) {
  let choice: T | null = null;
  const listeners = new Set<() => void>();
  const apply = (next: T | null) => {
    choice = next;
    onChange?.(next);
    for (const listener of listeners) listener();
  };
  const known = (value: string | null) => options.find((one) => one === value) ?? null;

  if (Platform.OS === "web") {
    // Read at once, so the first thing drawn is already right.
    try {
      apply(known(localStorage.getItem(key)));
    } catch {
      // Storage is blocked, so it is as if nothing was chosen.
    }
  } else {
    AsyncStorage.getItem(key).then(
      (value) => {
        if (value) apply(known(value));
      },
      () => undefined,
    );
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    choose: (next: T) => {
      apply(next);
      // If it can't be kept, it still holds until the app closes.
      AsyncStorage.setItem(key, next).catch(() => undefined);
    },
    useChoice: () => useSyncExternalStore(subscribe, () => choice),
  };
}
