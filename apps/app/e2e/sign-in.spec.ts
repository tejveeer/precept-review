import { expect, test } from "@playwright/test";
import { createSettledUser, createUser, expectAccessible, signIn } from "./helpers";

test("signed-out visitors see only the sign-in screen", async ({ page }) => {
  for (const path of ["/", "/precepts", "/settings", "/welcome", "/nowhere"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  }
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

test("first run: sign in, learn the statuses, create a precept", async ({ page }) => {
  await signIn(page, await createUser());
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  for (const status of ["Stable", "Fragile", "Breached"])
    await expect(page.getByText(status, { exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Create your first precept" }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Save precept" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a title.");

  await page.getByLabel("Title").fill("Reading");
  await page.getByLabel("Boundary (optional)").fill("10 pages before bed");
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByLabel("Search time zones").fill("new york");
  await page.getByRole("button", { name: "America/New York" }).click();
  await page.getByRole("button", { name: "Save precept" }).click();

  await expect(page.getByRole("heading", { name: "Precepts in effect" })).toBeVisible();
  await expect(page.getByText("Reading")).toBeVisible();
  await expect(page.getByText("10 pages before bed")).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await expect(page.getByText("Reading")).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText("America/New York")).toBeVisible();
});

test("the first run resumes if left before a precept is saved", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Create your first precept" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  await page.goto("/precepts");
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
});

test("losing the connection while saving keeps what was typed", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Create your first precept" }).click();
  await page.getByLabel("Title").fill("Reading");
  await page.route("**/rest/v1/**", (route) => route.abort());
  await page.getByRole("button", { name: "Save precept" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t connect");
  await expect(page.getByLabel("Title")).toHaveValue("Reading");
  await page.unroute("**/rest/v1/**");
  await page.getByRole("button", { name: "Save precept" }).click();
  await expect(page.getByRole("heading", { name: "Precepts in effect" })).toBeVisible();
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
  await expectAccessible(page);
  await page.getByRole("button", { name: "Change" }).click();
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
