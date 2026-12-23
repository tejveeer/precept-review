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
  await page.getByRole("link", { name: "Review" }).click();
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

  // The hint only shows in a week with something to look at.
  const hint = page.getByText("Select a square, precept or day");
  await expect(hint).toBeVisible();
  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(square(page, "One", "Not assessed$")).toHaveCount(7);
  await expect(hint).toHaveCount(0);
});

test("selecting a square shows details and can open that day", async ({ page }) => {
  const session = await createSettledUser(["One", "Two"], addDays(monday(), -14));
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
  await expect(page.getByRole("status").getByText("Observation", { exact: true })).toBeVisible();
  await expect(page.getByRole("status").getByText("Slipped", { exact: true })).toBeVisible();
  // It keeps its colour, and the others go pale.
  await expect(square(page, "One", "Breached").locator("..")).toHaveCSS("opacity", "1");
  await expect(square(page, "One", "Not").first().locator("..")).toHaveCSS("opacity", "0.5");
  // So do the names of the other precepts.
  const name = (title: string) =>
    page.getByRole("rowheader", { name: title }).locator("[role=button] > div");
  await expect(name("One")).toHaveCSS("opacity", "1");
  await expect(name("Two")).toHaveCSS("opacity", "0.5");
  const colour = await square(page, "One", "Breached")
    .getByTestId("square")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await page.getByRole("button", { name: "Open this day" }).click();
  const breached = page
    .getByRole("group", { name: "One status" })
    .getByRole("button", { name: "Breached" });
  await expect(breached).toHaveAttribute("aria-pressed", "true");
  // A status is the same colour in both views.
  await expect(breached.getByTestId("fill")).toHaveCSS("background-color", colour);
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
  const session = await createSettledUser(["One", "Two"], addDays(monday(), -14));
  const v = await ids(session);
  await api(session, "rpc/save_day", {
    day: monday(),
    entries: [
      { version_id: v["One"], status: "fragile" },
      { version_id: v["Two"], status: "stable" },
    ],
  });
  await openWeek(page, session);
  const key = page.getByRole("button", { name: "Fragile 1" });
  const name = (title: string) =>
    page.getByRole("rowheader", { name: title }).locator("[role=button] > div");
  // The first heading is the precept column, then Monday.
  const weekday = (n: number) =>
    page.getByRole("columnheader").nth(n).locator("[role=button] > *").first();
  const colour = (n: number) => weekday(n).evaluate((e) => getComputedStyle(e).color);
  const plain = await colour(1);
  await key.click();
  await expect(key).toHaveAttribute("aria-pressed", "true");
  // Only the precepts and days with that status stand out.
  await expect(name("One")).toHaveCSS("opacity", "1");
  await expect(name("Two")).toHaveCSS("opacity", "0.5");
  expect(await colour(1)).not.toBe(plain);
  expect(await colour(2)).toBe(plain);
  await key.click();
  await expect(key).toHaveAttribute("aria-pressed", "false");
  await expect(name("Two")).toHaveCSS("opacity", "1");
  expect(await colour(1)).toBe(plain);
});

test("picking a status in the key clears the selected square", async ({ page }) => {
  const session = await createSettledUser(["One", "Two"], addDays(monday(), -14));
  const v = await ids(session);
  await api(session, "rpc/save_day", {
    day: monday(),
    entries: [
      { version_id: v["One"], status: "stable", observation: "Calm" },
      { version_id: v["Two"], status: "fragile" },
    ],
  });
  await openWeek(page, session);
  const key = page.getByRole("button", { name: "Fragile 1" });
  const stable = square(page, "One", "Stable");
  const fragile = square(page, "Two", "Fragile");
  await stable.click();
  await expect(stable).toHaveAttribute("aria-pressed", "true");
  await key.click();
  await expect(key).toHaveAttribute("aria-pressed", "true");
  await expect(stable).toHaveAttribute("aria-pressed", "false");
  await expect(stable.locator("..")).toHaveCSS("opacity", "0.25");
  await expect(fragile.locator("..")).toHaveCSS("opacity", "1");
  await expect(page.getByText("Calm", { exact: true })).toHaveCount(0);
  // Unpicking it leaves nothing selected.
  await key.click();
  await expect(key).toHaveAttribute("aria-pressed", "false");
  await expect(stable).toHaveAttribute("aria-pressed", "false");
  await expect(stable.locator("..")).toHaveCSS("opacity", "1");
  await expect(fragile.locator("..")).toHaveCSS("opacity", "1");
});

test("a precept removed this week keeps its reviewed days, on one row", async ({ page }) => {
  const session = await createSettledUser(["Old", "Kept"], addDays(monday(), -14));
  const v = await ids(session);
  await api(session, "rpc/save_day", {
    day: monday(),
    entries: [{ version_id: v["Old"], status: "fragile", observation: "Close" }],
  });
  await signIn(page, session);
  await page.getByRole("link", { name: "Precepts" }).click();
  await page.getByRole("button", { name: "Remove Old" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await page.getByRole("link", { name: "Review" }).click();
  await expect(page.getByRole("rowheader")).toHaveText(["Old", "Kept"]);
  await expect(square(page, "Old", "Fragile, Close")).toHaveCount(1);
  if (today() !== addDays(monday(), 6)) {
    await square(page, "Old", "Not on your list$").last().click();
    await expect(page.getByRole("status")).toHaveText("Not on your list");
    await expect(page.getByRole("button", { name: "Open this day" })).toHaveCount(0);
  }

  // Added back in the same week, it carries on where it left off.
  await page.getByRole("link", { name: "Precepts" }).click();
  await page.getByRole("button", { name: "Add precept" }).click();
  await page.getByLabel("Title").fill("Old");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await page.getByRole("link", { name: "Review" }).click();
  await expect(page.getByRole("rowheader")).toHaveText(["Old", "Kept"]);
  await expect(square(page, "Old", "Fragile, Close")).toHaveCount(1);

  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(page.getByRole("rowheader")).toHaveText(["Old", "Kept"]);
  await page.getByRole("button", { name: "This week" }).click();
  await expect(page.getByRole("button", { name: "This week" })).toHaveCount(0);
});

test("a month gives each day one status, and a day opens in its week", async ({ page }) => {
  const last = addDays(`${today().slice(0, 7)}-01`, -1);
  const session = await createSettledUser(["One", "Two"], addDays(last, -14));
  const v = await ids(session);
  const save = (day: string, one: string, two?: string) =>
    api(session, "rpc/save_day", {
      day,
      entries: [
        { version_id: v["One"], status: one },
        ...(two ? [{ version_id: v["Two"], status: two }] : []),
      ],
    });
  await save(last, "stable", "breached");
  await save(addDays(last, -1), "stable", "stable");
  await save(addDays(last, -2), "stable");
  await openWeek(page, session);
  await page.getByRole("button", { name: "Monthly" }).click();
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page.getByRole("button", { name: "Stable 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Breached 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /: 1 of 2 assessed$/ })).toHaveCount(1);
  await expectAccessible(page);

  await page.getByRole("button", { name: /: Breached$/ }).click();
  await expect(page.getByRole("button", { name: "Weekly" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(square(page, "Two", "Breached").locator("..")).toHaveCSS("opacity", "1");
  await expect(square(page, "One", "Not").first().locator("..")).toHaveCSS("opacity", "0.5");
  await expect(page.getByRole("button", { name: "Open this day" })).toBeVisible();
});

test("the default view is chosen in Settings", async ({ page }) => {
  const session = await createSettledUser(["One"], addDays(monday(), -14));
  await openWeek(page, session);
  await page.getByRole("button", { name: "Change default" }).click();
  await page.getByRole("button", { name: "Use monthly" }).click();
  await page.getByRole("link", { name: "Review" }).click();
  await expect(page.getByRole("button", { name: "Monthly" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a precept or a day lists everything written there, and can be deselected", async ({
  page,
}) => {
  const first = addDays(monday(), -7);
  const session = await createSettledUser(["One", "Two"], addDays(first, -7));
  const v = await ids(session);
  await api(session, "rpc/save_day", {
    day: first,
    entries: [
      { version_id: v["One"], status: "fragile", observation: "Close" },
      { version_id: v["Two"], status: "stable", observation: "Calm" },
    ],
  });
  await api(session, "rpc/save_day", {
    day: addDays(first, 1),
    entries: [{ version_id: v["One"], status: "stable", observation: "Easier" }],
  });
  await openWeek(page, session);
  await page.getByRole("button", { name: "Previous week" }).click();
  const written = page.getByRole("listitem");
  const one = page.getByRole("button", { name: "One", exact: true });
  await one.click();
  await expect(written).toContainText(["Close", "Easier"]);
  await one.click();
  await expect(written).toHaveCount(0);
  await page.getByRole("columnheader").nth(1).getByRole("button").click();
  await expect(written).toContainText(["Close", "Calm"]);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(written).toHaveCount(0);
});
