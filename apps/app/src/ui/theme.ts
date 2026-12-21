import { useColorScheme } from "react-native";

const light = {
  background: "#ffffff",
  ink: "#1f1726",
  muted: "#655a6e",
  line: "#ddd5e2",
  /** Control outlines, dark enough to see against the background. */
  outline: "#8b7f94",
  soft: "#f3eef6",
  band: "#472058",
  action: "#472058",
  onAction: "#ffffff",
  stable: { background: "#d3eedb", ink: "#12502b" },
  fragile: { background: "#ffe5a3", ink: "#643e00" },
  breached: { background: "#ffd2cd", ink: "#85120e" },
};

const dark: typeof light = {
  background: "#17121c",
  ink: "#f1ebf5",
  muted: "#b3a6bd",
  line: "#3b3144",
  outline: "#7d7088",
  soft: "#251d2d",
  band: "#341641",
  action: "#e0b8f2",
  onAction: "#2a1035",
  stable: { background: "#17432b", ink: "#b9eecb" },
  fragile: { background: "#4f3a00", ink: "#ffdf91" },
  breached: { background: "#5e1d1a", ink: "#ffc6c0" },
};

export type Theme = typeof light;

export const useTheme = (): Theme => (useColorScheme() === "dark" ? dark : light);

/** The brand font has a separate file for each weight, so weight is chosen by family name. */
export const FONT = {
  regular: "InstrumentSans_400Regular",
  medium: "InstrumentSans_500Medium",
  bold: "InstrumentSans_600SemiBold",
} as const;
