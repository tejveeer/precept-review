import { useWindowDimensions } from "react-native";

/** From this width the picture stands beside the words. Below it, it lies above them. */
const BESIDE_FROM = 1000;

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const beside = width >= BESIDE_FROM;
  return {
    beside,
    /** Space to the left and right of the words. */
    gutter: width < 600 ? 20 : Math.min(112, Math.round(width * 0.078)),
    /** Space above the first line, when the picture is beside it. */
    top: Math.min(124, Math.round(height * 0.12)),
    height,
  };
}

/** The widest a line of words gets. */
export const COLUMN = 529;
