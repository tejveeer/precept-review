import { expect, test } from "@playwright/test";
import {
  createSettledUser,
  createUser,
  expectAccessible,
  get,
  review,
  signIn,
  today,
} from "./helpers";

test("signed-out visitors see only the sign-in screen", async ({ page }) => {
  for (const path of ["/", "/precepts", "/settings", "/welcome", "/nowhere"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  }
  // The shortcut for running on your own computer is not in a real build.
  await expect(page.getByRole("button", { name: /local tester/ })).toHaveCount(0);
  await expectAccessible(page);
});

test("a cancelled or broken sign-in is explained, without repeating the address", async ({
  page,
}) => {
  await page.goto("/auth/callback?error=access_denied&error_description=Call+555-0100");
  await expect(page.getByRole("alert")).toHaveText("Sign-in was cancelled.");
  await expect(page.getByText("555-0100")).toHaveCount(0);
  await page.goto("/auth/callback?code=made-up");
  await expect(page.getByRole("alert")).toHaveText("Google sign-in didn’t work. Try again.");
  await expectAccessible(page);
});

const FIVE = ["Not killing", "Not stealing", "No sexual misconduct", "Not lying", "No intoxicants"];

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
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await page.goto("/precepts");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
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
