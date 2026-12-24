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

test("visitors with no journal always see the landing page", async ({ page }) => {
  for (const path of ["/", "/precepts", "/settings", "/nowhere"]) {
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

test("a journal can be kept on the device, without signing in", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (/\/(rest|auth)\/v1\//.test(request.url())) asked.push(request.url());
  });
  await page.goto("/");
  await landing(page).click();
  await page.getByRole("button", { name: "Five precepts" }).click();
  await finish(page);
  await page.getByRole("button", { name: "Skip the tour" }).click();
  await page.getByRole("button", { name: "Stable" }).first().click();
  await page.getByRole("button", { name: "Save review" }).click();
  await expect(page.getByText("4 not assessed")).toBeVisible();
  // The landing page opens the app from now on.
  await page.goto("/");
  await expect(page).toHaveURL("/record");
  await expect(page.getByText("4 not assessed")).toBeVisible();
  await page.getByRole("link", { name: "Meta" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expectAccessible(page);
  expect(asked).toEqual([]);
});

const FIVE = ["No killing", "No stealing", "No cheating", "No lying", "No intoxicants"];

/** From the last step's list of precepts to the app. */
async function finish(page: Page) {
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Choose it myself" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Start reviewing" }).click();
}

test("first run: start with the five precepts", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 40.71, longitude: -74.01 });
  await signIn(page, await createUser());
  await expect(page.getByRole("button", { name: "Custom" })).toBeVisible();
  await expect(page.getByText("No killing")).toHaveCount(0);
  await expectAccessible(page);

  await page.getByRole("button", { name: "Five precepts" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(5);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByText("America/New York")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("link", { name: "privacy policy" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Start reviewing" }).click();
  await page.getByRole("button", { name: "Skip the tour" }).click();

  await expect(page.getByRole("heading", { name: /^Today, / })).toBeVisible();
  await expect(page.getByRole("group", { name: /status$/ })).toHaveCount(5);
  await page.getByRole("link", { name: "Precepts" }).click();
  await page.reload();
  await expect(page.getByRole("group")).toHaveCount(5);
  const shown = await page
    .getByRole("group")
    .evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")));
  expect(shown).toEqual(FIVE);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText("America/New York")).toBeVisible();
});

test("first run: eight precepts, changed and moved in place", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Eight precepts" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(8);
  await page.getByRole("button", { name: "Edit No lying" }).click();
  await page.getByLabel("Title").fill("Careful speech");
  await page.getByLabel("Boundary (optional)").fill("Silence is fine");
  await page.getByRole("button", { name: "Done with Careful speech" }).click();
  await page.getByRole("button", { name: "Remove No luxury beds" }).click();
  await page.getByRole("slider", { name: "Move No killing" }).press("ArrowDown");
  // Going back, in the app or the browser, keeps what was changed.
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Eight precepts" }).click();
  await expect(page.getByText("Silence is fine")).toBeVisible();
  await finish(page);
  await page.getByRole("button", { name: "Skip the tour" }).click();
  const reviews = page.getByRole("group", { name: /status$/ });
  await expect(reviews).toHaveCount(7);
  await expect(reviews.first()).toHaveAccessibleName(/^No stealing/);
});

test("first run: custom starts empty", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Custom" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await page.getByRole("button", { name: "Add a precept" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a title for each precept.");
  await page.getByLabel("Title").fill("No gossip");
  await finish(page);
  await page.getByRole("button", { name: "Skip the tour" }).click();
  await expect(page.getByRole("group", { name: /status$/ })).toHaveCount(1);
});

test("the first run starts again if left before it is finished", async ({ page }) => {
  await signIn(page, await createUser());
  for (const path of ["/welcome/confirm", "/precepts"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Five precepts" })).toBeVisible();
  }
});

test("losing the connection during the first run can be retried", async ({ page }) => {
  await signIn(page, await createUser());
  await page.getByRole("button", { name: "Five precepts" }).click();
  await page.route("**/rest/v1/**", (route) => route.abort());
  await finish(page);
  await expect(page.getByRole("alert")).toContainText("Couldn’t connect");
  await page.unroute("**/rest/v1/**");
  await page.getByRole("button", { name: "Start reviewing" }).click();
  await page.getByRole("button", { name: "Skip the tour" }).click();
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
  await expect(page.getByRole("button", { name: "Five precepts" })).toBeVisible();
  expect(await get(session, "precept_versions?select=id")).toEqual([]);
  expect(await get(session, "assessments?select=id")).toEqual([]);
  await page.getByRole("button", { name: "Five precepts" }).click();
  await finish(page);
  await page.getByRole("button", { name: "Skip the tour" }).click();
  await expect(page.getByRole("group", { name: /status$/ })).toHaveCount(5);
  await expect(page.getByText("Old precept")).toHaveCount(0);
});

test("delete the account, after confirming", async ({ page }) => {
  const session = await createSettledUser("Old precept");
  await review(session, [today()]);
  await signIn(page, session);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByRole("button", { name: "Keep my account" }).click();
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL("/delete-account");
  await expect(page.getByRole("status")).toContainText("have been deleted");
  expect(await get(session, "precept_versions?select=id")).toEqual([]);
  await page.goto("/settings");
  await expect(landing(page)).toBeVisible();
});
