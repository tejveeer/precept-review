import type { ImageSourcePropType } from "react-native";

export type PictureName = "daisies" | "roses" | "tree" | "meadow" | "blossom";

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
  daisies: {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles images
    source: require("../../assets/pictures/daisies.jpg") as ImageSourcePropType,
    focus: [0.5, 0.56],
    root: [0.58, 1.1],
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
    sway: 0.022,
  },
  meadow: {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles images
    source: require("../../assets/pictures/meadow.jpg") as ImageSourcePropType,
    focus: [0.58, 0.44],
    root: [0.7, 1.05],
    sway: 0.03,
  },
  blossom: {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles images
    source: require("../../assets/pictures/blossom.jpg") as ImageSourcePropType,
    focus: [0.55, 0.52],
    root: [0.5, 1.05],
    sway: 0.03,
  },
};

/** Daisies for recording, roses for reviewing, a meadow for settings, a blossoming branch for Meta, and the tree for what lasts. */
export function pictureFor(path: string): PictureName {
  if (path === "/record") return "daisies";
  if (path === "/review") return "roses";
  if (path === "/settings") return "meadow";
  if (path.startsWith("/meta") || path.startsWith("/admin")) return "blossom";
  return "tree";
}
