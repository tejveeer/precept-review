import { createContext, use } from "react";
import { useAppearance } from "./appearance";

/**
 * One set for every view and both themes, so a status always looks the same. Moss, straw and brick:
 * soft enough to sit in large blocks, and clear on white and on black.
 */
const STATUS_COLOURS = {
  stable: { background: "#647a50", ink: "#ffffff" },
  fragile: { background: "#d9b650", ink: "#0b0c0e" },
  breached: { background: "#ae4a41", ink: "#ffffff" },
};

/** The coral of the logo's petals, which is the same block in both themes. */
const ACCENT_BLOCK = { accentBlock: "#f0805f", onAccent: "#0b0c0e" };

/**
 * Ink for what is read, coral for where someone is and what to press next, and two greys for the
 * rest: `muted` for details, `faint` for what is there only if it is looked for.
 */
const light = {
  background: "#ffffff",
  ink: "#0b0c0e",
  muted: "#62666d",
  faint: "#73777e",
  /** Coral as words. */
  accent: "#bd431f",
  /** The names of the statuses, before one is chosen. */
  tint: { stable: "#566b43", fragile: "#7f671d", breached: "#a2463d" },
  line: "#e4e4e7",
  /** Control outlines, dark enough to see against the background. */
  outline: "#85888f",
  soft: "#f3f3f1",
  /** An empty square while it is selected. */
  chosen: "#dcdcd8",
  action: "#0b0c0e",
  onAction: "#ffffff",
  problem: "#a30d0d",
  /** The number on a tab. The coral of the branch on Meta. */
  news: "#c4452c",
  ...ACCENT_BLOCK,
  ...STATUS_COLOURS,
};

const dark: typeof light = {
  background: "#08090b",
  ink: "#f1f1ee",
  muted: "#a0a3a9",
  faint: "#7d8188",
  accent: "#f0805f",
  tint: { stable: "#8fa67a", fragile: "#b89c52", breached: "#c47a70" },
  line: "#26282c",
  outline: "#73767d",
  soft: "#17191c",
  chosen: "#34373c",
  action: "#f1f1ee",
  onAction: "#0b0c0e",
  problem: "#ff8d84",
  news: "#c4452c",
  ...ACCENT_BLOCK,
  ...STATUS_COLOURS,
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
