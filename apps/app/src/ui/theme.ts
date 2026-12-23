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

/** Words straight on a photograph, which is dark in both appearances. */
const onPicture: typeof light = {
  ...dark,
  background: "transparent",
  ink: "#ffffff",
  muted: "#d9dbdf",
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
