import { deviceChoice } from "./device-choice";

export const REVIEW_VIEWS = ["weekly", "monthly"] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];

const { choose, useChoice } = deviceChoice("review-view", REVIEW_VIEWS);

export const chooseDefaultView = choose;
/** The view that Review opens on. */
export const useDefaultView = (): ReviewView => useChoice() ?? "weekly";
