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

/** The interface is white, ink and grey. Colour belongs to the photographs and the statuses. */
const light = {
  background: "#ffffff",
  ink: "#0b0c0e",
  muted: "#62666d",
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
  ...STATUS_COLOURS,
};

const dark: typeof light = {
  background: "#08090b",
  ink: "#f1f1ee",
  muted: "#a0a3a9",
  line: "#26282c",
  outline: "#73767d",
  soft: "#17191c",
  chosen: "#34373c",
  action: "#f1f1ee",
  onAction: "#0b0c0e",
  problem: "#ff8d84",
  news: "#c4452c",
  ...STATUS_COLOURS,
};

export type Theme = typeof light;

export const useTheme = (): Theme => (useAppearance() === "dark" ? dark : light);

/** One face for everything. Each weight is a separate file, so weight is a family name. */
export const FONT = {
  light: "HankenGrotesk_300Light",
  regular: "HankenGrotesk_400Regular",
  bold: "HankenGrotesk_600SemiBold",
} as const;
