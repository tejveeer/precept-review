import type { ImageSourcePropType } from "react-native";

export type PictureName = "daisy" | "roses" | "tree";

interface Picture {
  source: ImageSourcePropType;
  /** The point kept in view when the photograph is cropped, from the top left, 0 to 1. */
  focus: readonly [x: number, y: number];
  /** Where the plant is rooted. Wind moves it more the further it is from here. */
  root: readonly [x: number, y: number];
  /** How far it leans, as a share of the photograph's width. */
  sway: number;
}

export const PICTURES: Record<PictureName, Picture> = {
  daisy: {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles images
    source: require("../../assets/pictures/daisy.jpg") as ImageSourcePropType,
    focus: [0.38, 0.42],
    root: [0.6, 1.05],
    sway: 0.03,
  },
  roses: {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles images
    source: require("../../assets/pictures/roses.jpg") as ImageSourcePropType,
    focus: [0.48, 0.45],
    root: [0.55, 1],
    sway: 0.034,
  },
  tree: {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles images
    source: require("../../assets/pictures/tree.jpg") as ImageSourcePropType,
    focus: [0.55, 0.4],
    root: [0.47, 1],
    sway: 0.016,
  },
};

/** One flower for a day, several for a week, and the tree for what lasts. */
export function pictureFor(path: string): PictureName {
  if (path === "/day") return "daisy";
  if (path === "/week") return "roses";
  return "tree";
}
