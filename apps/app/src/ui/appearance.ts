import { Appearance, Platform, useColorScheme } from "react-native";
import { deviceChoice } from "../data/device-choice";

export const APPEARANCES = ["light", "dark"] as const;
export type AppearanceChoice = (typeof APPEARANCES)[number];

/** Kept on this device, since a phone and a computer may want different ones. index.html reads it too. */
const { choose, useChoice } = deviceChoice("appearance", APPEARANCES, (next) => {
  // Whatever the system draws, such as scroll bars and date pickers, has to match.
  if (Platform.OS !== "web") Appearance.setColorScheme(next ?? "unspecified");
  // "Only" also asks browsers not to recolour the page themselves.
  else document.documentElement.style.colorScheme = next ? `only ${next}` : "";
});

export const chooseAppearance = choose;

/** Until someone chooses, the app starts with whichever the device uses. */
export function useAppearance(): AppearanceChoice {
  const device = useColorScheme() === "dark" ? "dark" : "light";
  return useChoice() ?? device;
}
