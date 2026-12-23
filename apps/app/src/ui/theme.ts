import { createContext, use } from "react";
import { useAppearance } from "./appearance";

/** The coral of the logo's petals, which is the same block in both themes. */
const ACCENT_BLOCK = { accentBlock: "#f0805f", onAccent: "#0b0c0e" };

/**
 * White, ink, grey and one colour. Coral is for the next thing to do or read on a page. The statuses
 * take one each, so they are told apart at a glance: Stable grey, Fragile ink, Breached coral.
 * `muted` is for details, and `faint` for what is there only if it is looked for.
 */
const light = {
  background: "#ffffff",
  ink: "#0b0c0e",
  muted: "#62666d",
  faint: "#73777e",
  /** Coral as words. */
  accent: "#bd431f",
  line: "#e4e4e7",
  /** Control outlines, dark enough to see against the background. */
  outline: "#85888f",
  soft: "#f3f3f1",
  /** An empty square while it is selected. */
  chosen: "#dcdcd8",
  action: "#0b0c0e",
  onAction: "#ffffff",
  problem: "#a30d0d",
  ...ACCENT_BLOCK,
  stable: { background: "#c8cac8", ink: "#0b0c0e" },
  fragile: { background: "#26282c", ink: "#ffffff" },
  breached: { background: "#f0805f", ink: "#0b0c0e" },
};

const dark: typeof light = {
  background: "#08090b",
  ink: "#f1f1ee",
  muted: "#a0a3a9",
  faint: "#7d8188",
  accent: "#f0805f",
  line: "#26282c",
  outline: "#73767d",
  soft: "#17191c",
  chosen: "#34373c",
  action: "#f1f1ee",
  onAction: "#0b0c0e",
  problem: "#ff8d84",
  ...ACCENT_BLOCK,
  stable: { background: "#484c53", ink: "#f1f1ee" },
  fragile: { background: "#e6e6e1", ink: "#0b0c0e" },
  breached: { background: "#f0805f", ink: "#0b0c0e" },
};

/** Words straight on a photograph, which is dark in both appearances. */
const onPicture: typeof light = {
  ...dark,
  background: "transparent",
  ink: "#ffffff",
  muted: "#d9dbdf",
  faint: "#d9dbdf",
  // Coral is lost on a photograph.
  accent: "#ffffff",
  accentBlock: "#ffffff",
  line: "#ffffff40",
  outline: "#ffffffa6",
  soft: "#08090b80",
  chosen: "#ffffff4d",
  action: "#ffffff",
  problem: "#ffc4be",
};

export type Theme = typeof light;

/** Whether the words lie on a photograph. */
export const OnPicture = createContext(false);

export function useTheme(): Theme {
  const paper = useAppearance() === "dark" ? dark : light;
  return use(OnPicture) ? onPicture : paper;
}

/** One face for everything. Each weight is a separate file, so weight is a family name. */
export const FONT = {
  light: "HankenGrotesk_300Light",
  regular: "HankenGrotesk_400Regular",
  bold: "HankenGrotesk_600SemiBold",
} as const;
