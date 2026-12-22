import { addDays, weekStart } from "@precept-review/core";
import { expect, test, type Page } from "@playwright/test";
import {
  api,
  createSettledUser,
  expectAccessible,
  get,
  signIn,
  today,
  type Session,
} from "./helpers";

const monday = () => weekStart(today());
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;
const square = (page: Page, title: string, state: RegExp | string) =>
  page.getByRole("button", {
    name: new RegExp(`^${title}, .*: ${typeof state === "string" ? state : state.source}`),
  });

async function openWeek(page: Page, session: Session) {
  await signIn(page, session);
  await page.getByRole("link", { name: "Week" }).click();
  await expect(page.getByRole("table")).toBeVisible();
}

async function ids(session: Session) {
  return Object.fromEntries(
    (
      (await get(session, "precept_versions?select=id,title")) as { id: string; title: string }[]
    ).map((v) => [v.title, v.id]),
  );
}

test("the grid shows statuses, counts and the difference between empty squares", async ({
  page,
}) => {
  const session = await createSettledUser(["One", "Two"], addDays(monday(), -14));
  const v = await ids(session);
  await api(session, "rpc/save_day", {
    day: monday(),
    entries: [
      { version_id: v["One"], status: "stable" },
      { version_id: v["Two"], status: "fragile", observation: "Close" },
    ],
  });
  await openWeek(page, session);
  await expectAccessible(page);
  await expect(page.getByRole("button", { name: "Stable 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fragile 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Breached 0" })).toBeVisible();
  await expect(square(page, "One", "Stable")).toHaveCount(1);
  await expect(square(page, "Two", "Fragile, Close")).toHaveCount(1);
  const row = page.getByRole("row", { name: /^One/ });
  const stableColumn = page.getByRole("columnheader", { name: "Stable", exact: true });
  if (isPhone(page)) {
    await expect(stableColumn).toHaveCount(0);
    await expect(row).not.toContainText("1/1");
  } else {
    await expect(stableColumn).toBeVisible();
    await expect(row).toContainText("1/1");
  }
  if (today() !== monday()) await expect(square(page, "One", "Not assessed$")).not.toHaveCount(0);
  if (today() !== addDays(monday(), 6))
    await expect(square(page, "One", "Not yet due$")).not.toHaveCount(0);

  await page.getByRole("button", { name: "Next week" }).isDisabled();
  await expect(page.getByRole("button", { name: "Next week" })).toBeDisabled();
});

test("selecting a square shows details and can open that day", async ({ page }) => {
  const session = await createSettledUser(["One"], addDays(monday(), -14));
  const v = await ids(session);
  await api(session, "rpc/save_day", {
    day: monday(),
    entries: [{ version_id: v["One"], status: "breached", observation: "Slipped" }],
  });
  await openWeek(page, session);
  const dot = square(page, "One", "Breached").getByTestId("observation-dot");
  const before = await dot.boundingBox();
  await square(page, "One", "Breached").click();
  expect(await dot.boundingBox()).toEqual(before);
  await expect(page.getByRole("status")).toContainText("One, breached");
  await expect(page.getByRole("status")).toContainText("Slipped");
  // It keeps its colour, and the others go pale.
  await expect(square(page, "One", "Breached").locator("..")).toHaveCSS("opacity", "1");
  await expect(square(page, "One", "Not").first().locator("..")).toHaveCSS("opacity", "0.5");
  const colour = await square(page, "One", "Breached")
    .getByTestId("square")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await page.getByRole("button", { name: "Open this day" }).click();
  const breached = page
    .getByRole("group", { name: "One status" })
    .getByRole("button", { name: "Breached" });
  await expect(breached).toHaveAttribute("aria-pressed", "true");
  // A status is the same colour in both views.
  await expect(breached.locator("> div").first()).toHaveCSS("background-color", colour);
  await expect(page.getByLabel("One observation")).toHaveValue("Slipped");
});

test("a square gives under a press, and its dot stays where it is", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const session = await createSettledUser(["One"], addDays(monday(), -14));
  const v = await ids(session);
  await api(session, "rpc/save_day", {
    day: monday(),
    entries: [{ version_id: v["One"], status: "breached", observation: "Slipped" }],
  });
  await openWeek(page, session);
  const one = square(page, "One", "Breached");
  const width = async () => (await one.getByTestId("square").boundingBox())?.width ?? 0;
  const dot = one.getByTestId("observation-dot");
  const [rest, before] = [await width(), await dot.boundingBox()];
  await one.hover();
  await page.mouse.down();
  await expect.poll(width).toBeLessThan(rest * 0.95);
  expect(await dot.boundingBox()).toEqual(before);
  await page.mouse.up();
  await expect.poll(width).toBeCloseTo(rest, 0);
});

test("the key highlights one status", async ({ page }) => {
  const session = await createSettledUser(["One"], addDays(monday(), -14));
  await openWeek(page, session);
  const key = page.getByRole("button", { name: "Breached 0" });
  await key.click();
  await expect(key).toHaveAttribute("aria-pressed", "true");
  await key.click();
  await expect(key).toHaveAttribute("aria-pressed", "false");
});

test("earlier weeks, and precepts that start or end within them", async ({ page }) => {
  const lastWeek = addDays(monday(), -7);
  const session = await createSettledUser(["Old"], addDays(monday(), -30));
  const v = await ids(session);
  await api(session, "rpc/change_precepts", {
    operations: [
      {
        type: "retire",
        version_id: v["Old"],
        retired_on: addDays(lastWeek, 3),
        expected: {
          title: "Old",
          boundary: null,
          effective_from: addDays(monday(), -30),
          retired_on: null,
        },
      },
      { type: "create", title: "New", boundary: null, effective_from: addDays(lastWeek, 3) },
    ],
  });
  await openWeek(page, session);
  await expect(page.getByRole("row", { name: /^Old/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page.getByRole("button", { name: "This week" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /^Old \(until/ })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /^New \(from/ })).toBeVisible();
  await expect(square(page, "New", "Not in effect$")).toHaveCount(3);
  // Phones leave the dates out of the grid and show them with the selected square instead.
  await expect(page.getByText(/^New \(from/)).toHaveCount(isPhone(page) ? 0 : 1);
  await square(page, "New", "Not in effect$").first().click();
  await expect(page.getByText(/^Applies from/)).toHaveCount(isPhone(page) ? 1 : 0);
  await page.getByRole("button", { name: "This week" }).click();
  await expect(page.getByRole("button", { name: "This week" })).toHaveCount(0);
});
