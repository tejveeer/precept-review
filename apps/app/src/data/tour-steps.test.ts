import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { TOUR } from "./tour-steps";

const app = new URL("../app/(main)/", import.meta.url);
const screens = readdirSync(app, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => ({ file, code: readFileSync(new URL(file, app), "utf8") }));

it("shows something on every tab", () => {
  const layout = screens.find(({ file }) => file === "_layout.tsx")?.code ?? "";
  const tabs = [...layout.matchAll(/\{ href: "(\/\w+)"/g)].map(([, href]) => href);
  expect(tabs.length).toBeGreaterThan(0);
  expect([...new Set(TOUR.map(({ tab }) => tab))]).toEqual(tabs);
});

it.each(TOUR)("$target is on $tab", ({ tab, target }) => {
  const screen = screens.filter(({ file }) => `/${file}`.startsWith(tab));
  const there = new RegExp(`<TourTarget[^>]* name="${target}"`);
  expect(screen.some(({ code }) => there.test(code))).toBe(true);
});
