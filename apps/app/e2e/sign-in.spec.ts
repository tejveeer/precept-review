import { expect, test, type Page } from "@playwright/test";
import {
  createSettledUser,
  createUser,
  expectAccessible,
  get,
  review,
  signIn,
  today,
} from "./helpers";

const landing = (page: Page) => page.getByRole("link", { name: "Start reviewing" }).first();

test("signed-out visitors always see the landing page", async ({ page }) => {
  for (const path of ["/", "/precepts", "/settings", "/welcome", "/sign-in", "/nowhere"]) {
    await page.goto(path);
    await expect(landing(page)).toBeVisible();
    await expect(page).toHaveURL("/");
  }
});

test("a broken sign-in is explained, without repeating the address", async ({ page }) => {
  await page.goto("/auth/callback?error=access_denied&error_description=Call+555-0100");
  await expect(landing(page)).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(page.getByText("555-0100")).toHaveCount(0);
  for (const answer of ["?code=made-up", "#id_token=made-up&state=made-up"]) {
    await page.goto(`/auth/callback${answer}`);
    await expect(page.getByRole("alert")).toHaveText("Google sign-in didn’t work. Try again.");
    await expect(page).toHaveURL("/");
  }
});

const FIVE = ["No killing", "No stealing", "No cheating", "No lying", "No intoxicants"];

test("first run: learn the statuses and start with the five precepts", async ({ page }) => {
  await signIn(page, await createUser());
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  for (const status of ["Stable", "Fragile", "Breached"])
    await expect(page.getByText(status, { exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Your precepts" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(5);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Change time zone" }).click();
  await page.getByLabel("Search time zones").fill("new york");
  await page.getByRole("button", { name: "America/New York" }).click();
  await page.getByRole("button", { name: "Start with these" }).click();

  await expect(page.getByRole("heading", { name: /^Today, / })).toBeVisible();
  await expect(page.getByRole("group", { name: /status$/ })).toHaveCount(5);
  await page.getByRole("link", { name: "Precepts" }).click();
  await expect(page.getByRole("heading", { name: "Your precepts" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("group")).toHaveCount(5);
  const shown = await page
    .getByRole("group")
    .evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")));
  expect(shown).toEqual(FIVE);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText("America/New York")).toBeVisible();
});

test("first run: start with eight precepts, changed in place", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Edit No lying" }).click();
  await page.getByLabel("Title").fill("Careful speech");
  await page.getByLabel("Boundary (optional)").fill("Silence is fine");
  await page.getByRole("button", { name: "Eight precepts" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(8);
  await expect(page.getByText("Careful speech")).toBeVisible();
  await page.getByRole("button", { name: "Remove No luxurious beds" }).click();
  await page.getByRole("button", { name: "Add your own" }).click();
  await page.getByRole("button", { name: "Start with these" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a title for each precept.");
  await page.getByLabel("Title").fill("No gossip");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Start with these" }).click();
  await expect(page.getByRole("group", { name: /status$/ })).toHaveCount(8);
  await expect(page.getByText("Silence is fine")).toBeVisible();
  await expect(page.getByText("No luxurious beds")).toHaveCount(0);
});

test("the first run resumes if left before it is finished", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  await page.goto("/precepts");
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
});

test("losing the connection during the first run can be retried", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Continue" }).click();
  await page.route("**/rest/v1/**", (route) => route.abort());
  await page.getByRole("button", { name: "Start with these" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t connect");
  await page.unroute("**/rest/v1/**");
  await page.getByRole("button", { name: "Start with these" }).click();
  await expect(page.getByRole("group", { name: /status$/ })).toHaveCount(5);
});

test("a failed load can be retried", async ({ page }) => {
  await page.route("**/rest/v1/**", (route) => route.abort());
  await signIn(page, await createSettledUser("Quiet hour"));
  // The app quietly retries for a few seconds first.
  await expect(page.getByRole("heading", { name: "Your precepts didn’t load" })).toBeVisible({
    timeout: 20_000,
  });
  await expectAccessible(page);
  await page.unroute("**/rest/v1/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Quiet hour")).toBeVisible();
});

test("settings: change the time zone and sign out", async ({ page }) => {
  await signIn(page, await createSettledUser("Quiet hour"));
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Change time zone" }).click();
  await page.getByLabel("Search time zones").fill("tokyo");
  await page.getByRole("button", { name: "Asia/Tokyo" }).click();
  await expect(page.getByText("Asia/Tokyo")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Asia/Tokyo")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(landing(page)).toBeVisible();
  await page.goto("/precepts");
  await expect(landing(page)).toBeVisible();
  await expect(page.getByText("Quiet hour")).toHaveCount(0);
});

test("the next person on the same device sees only their own precepts", async ({ page }) => {
  await signIn(page, await createSettledUser("Ana’s precept"));
  await expect(page.getByText("Ana’s precept")).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.unrouteAll();
  await signIn(page, await createSettledUser("Ben’s precept"));
  await expect(page.getByText("Ben’s precept")).toBeVisible();
  await expect(page.getByText("Ana’s precept")).toHaveCount(0);
});

test("erase all data and start again, after confirming", async ({ page }) => {
  const session = await createSettledUser("Old precept");
  await review(session, [today()]);
  await signIn(page, session);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Erase all my data" }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Keep my data" }).click();
  await page.getByRole("button", { name: "Erase all my data" }).click();
  await page.getByRole("button", { name: "Erase everything" }).click();
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  expect(await get(session, "precept_versions?select=id")).toEqual([]);
  expect(await get(session, "assessments?select=id")).toEqual([]);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Start with these" }).click();
  await expect(page.getByRole("group", { name: /status$/ })).toHaveCount(5);
  await expect(page.getByText("Old precept")).toHaveCount(0);
});
