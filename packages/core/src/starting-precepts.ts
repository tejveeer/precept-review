/**
 * The lists a new user can start from, in their traditional order. Each person changes theirs as
 * they like. They come without a boundary, because where the line falls is for each person to say.
 */
export const FIVE_PRECEPTS = [
  { title: "No killing", boundary: null },
  { title: "No stealing", boundary: null },
  { title: "No cheating", boundary: null },
  { title: "No lying", boundary: null },
  { title: "No intoxicants", boundary: null },
] as const;

/** The third is stricter than in the five, and three more follow. */
export const EIGHT_PRECEPTS = [
  { title: "No killing", boundary: null },
  { title: "No stealing", boundary: null },
  { title: "No sexual activity", boundary: null },
  { title: "No lying", boundary: null },
  { title: "No intoxicants", boundary: null },
  { title: "No eating after noon", boundary: null },
  { title: "No entertainment or adornment", boundary: null },
  { title: "No luxurious beds", boundary: null },
] as const;
