import { useColorScheme } from "react-native";

/** The interface is white, ink and grey. Colour belongs to the photographs and the statuses. */
const light = {
  background: "#ffffff",
  ink: "#0b0c0e",
  muted: "#62666d",
  line: "#e4e4e7",
  /** Control outlines, dark enough to see against the background. */
  outline: "#85888f",
  soft: "#f3f3f1",
  action: "#0b0c0e",
  onAction: "#ffffff",
  problem: "#a30d0d",
  // Taken from the photographs: moss, lit leaves and the red cloth.
  stable: { background: "#4f6239", ink: "#ffffff" },
  fragile: { background: "#edc11c", ink: "#0b0c0e" },
  breached: { background: "#a30d0d", ink: "#ffffff" },
};

const dark: typeof light = {
  background: "#08090b",
  ink: "#f1f1ee",
  muted: "#a0a3a9",
  line: "#26282c",
  outline: "#73767d",
  soft: "#17191c",
  action: "#f1f1ee",
  onAction: "#0b0c0e",
  problem: "#ff8d84",
  stable: { background: "#5b7043", ink: "#ffffff" },
  fragile: { background: "#edc11c", ink: "#0b0c0e" },
  breached: { background: "#b01616", ink: "#ffffff" },
};

export type Theme = typeof light;

export const useTheme = (): Theme => (useColorScheme() === "dark" ? dark : light);

/**
 * A quiet serif names things, and a plain sans does the rest. Each weight is a separate file, so
 * weight is chosen by family name.
 */
export const FONT = {
  serif: "Newsreader_400Regular",
  serifMedium: "Newsreader_500Medium",
  regular: "HankenGrotesk_400Regular",
  bold: "HankenGrotesk_600SemiBold",
} as const;
