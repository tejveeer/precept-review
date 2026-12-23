export const clamp = (n: number, low = 0, high = 1) => Math.max(low, Math.min(high, n));

/** How far `n` is from `from` to `to`, 0 to 1. */
export const part = (n: number, from: number, to: number) => clamp((n - from) / (to - from));

/** An element the page always has. */
export function find(selector: string, within: ParentNode = document) {
  const element = within.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`The page has no ${selector}`);
  return element;
}

export const findAll = (selector: string, within: ParentNode = document) => [
  ...within.querySelectorAll<HTMLElement>(selector),
];

/** With reduced motion everything stands still, already finished. The head of the page decides. */
export const calm = document.documentElement.classList.contains("still");
