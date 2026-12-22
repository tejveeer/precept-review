import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { api, createSettledUser, expectAccessible, signIn, type Session } from "./helpers";

// Requests are shared by everyone, and tests run at the same time, so each uses its own words.
const words = (about: string) => `${about} ${randomUUID().slice(0, 8)}`;
const request = (page: Page | Locator, body: string) =>
  page.getByRole("group", { name: body, exact: true });
const part = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

async function createAdmin(): Promise<Session> {
  const session = await createSettledUser("Quiet hour");
  // Set by supabase/initial-admin-password.sql before the tests run.
  await api(session, "rpc/admin_unlock", { password: "browser-tests-only" });
  await api(session, "rpc/admin_set_admin", { account: session.user.id, admin: true });
  return session;
}

async function openMeta(page: Page, session: Session) {
  await signIn(page, session);
  await page.getByRole("link", { name: /^Meta/ }).click();
  await expect(page.getByRole("heading", { name: "Meta" })).toBeVisible();
}

async function ask(page: Page, kind: string, body: string) {
  await page.getByRole("button", { name: "Make a request" }).click();
  await page.getByRole("button", { name: kind, exact: true }).click();
  await page.getByRole("textbox", { name: "Your request" }).fill(body);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(request(page, body)).toBeVisible();
}

test("a request can be made, upvoted and removed, and shows no one's identity", async ({
  page,
  browser,
}) => {
  const body = words("Bigger squares");
  const ana = await createSettledUser("Quiet hour");
  await openMeta(page, ana);
  await expect(page.getByTestId("picture-blossom")).toBeVisible();
  await page.getByRole("button", { name: "Make a request" }).click();
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Cancel" }).click();
  await ask(page, "Bug", body);

  const context = await browser.newContext();
  const other = await context.newPage();
  await openMeta(other, await createSettledUser("Quiet hour"));
  const seen = request(other, body);
  await expect(seen).toContainText("Bug");
  await expect(seen).not.toContainText("yours");
  await expect(other.getByText(ana.user.email)).toHaveCount(0);
  await expect(seen.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await seen.getByRole("button", { name: "Upvote, 1 so far" }).click();
  await expect(seen.getByRole("button", { name: "Upvote, 2 so far", pressed: true })).toBeVisible();
  await expectAccessible(other);
  await other.reload();
  await seen.getByRole("button", { name: "Upvote, 2 so far", pressed: true }).click();
  await expect(
    seen.getByRole("button", { name: "Upvote, 1 so far", pressed: false }),
  ).toBeVisible();
  await context.close();

  await expect(request(page, body)).toContainText("Bug, yours");
  await request(page, body).getByRole("button", { name: "Remove" }).click();
  await expect(request(page, body)).toHaveCount(0);
});

test("in progress and requests fold away, and completed stays last", async ({ page }) => {
  await openMeta(page, await createSettledUser("Quiet hour"));
  const body = words("Folding");
  await ask(page, "Feature", body);
  const places = await Promise.all(
    ["In progress", "Requests", "Completed"].map((name) => part(page, name).boundingBox()),
  );
  expect(places.map((p) => p?.y)).toEqual(places.map((p) => p?.y).sort((a = 0, b = 0) => a - b));
  const fold = page.getByRole("button", { name: /^Requests/, expanded: true });
  await fold.click();
  await expect(request(page, body)).toHaveCount(0);
  await page.getByRole("button", { name: /^Requests/, expanded: false }).click();
  await expect(request(page, body)).toBeVisible();
  await expect(part(page, "Completed").getByRole("button")).toHaveCount(0);
});

test("completing a request tells its maker personally, and everyone else with a number", async ({
  page,
  browser,
}) => {
  const body = words("Week loses its place");
  const maker = await createSettledUser("Quiet hour");
  await api(maker, "rpc/add_request", { kind: "bug", body });
  const bystander = await createSettledUser("Quiet hour");

  await openMeta(page, await createAdmin());
  await page.getByRole("button", { name: "Manage requests" }).click();
  await request(page, body).getByRole("button", { name: "Start" }).click();
  await expect(request(part(page, "In progress"), body)).toBeVisible();
  await expectAccessible(page);
  await request(page, body).getByRole("button", { name: "Complete" }).click();
  await expect(request(part(page, "Completed"), body)).toBeVisible();

  const makers = await (await browser.newContext()).newPage();
  await signIn(makers, maker);
  const popup = makers.getByRole("status", { name: "Your requests" });
  await expect(popup).toContainText("Your bug was fixed");
  await expect(popup).toContainText(body);
  await expectAccessible(makers);
  const closed = makers.waitForResponse("**/rpc/close_notices");
  await popup.getByRole("button", { name: "Close" }).click();
  await closed;
  await expect(popup).toHaveCount(0);
  await makers.reload();
  await expect(makers.getByRole("link", { name: /^Meta/ })).toBeVisible();
  await expect(popup).toHaveCount(0);
  await makers.context().close();

  const theirs = await (await browser.newContext()).newPage();
  await signIn(theirs, bystander);
  const tab = theirs.getByRole("link", { name: /^Meta, \d+ new$/ });
  await expect(tab).toBeVisible();
  await expect(theirs.getByRole("status", { name: "Your requests" })).toHaveCount(0);
  await expectAccessible(theirs);
  await tab.click();
  await expect(request(theirs, body)).toContainText("New");
  await expect(theirs.getByRole("link", { name: "Meta", exact: true })).toBeVisible();
  await theirs.context().close();
});

test("an admin can make another account an admin, who then needs no password", async ({ page }) => {
  const other = await createSettledUser("Quiet hour");
  await signIn(page, await createAdmin());
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Open admin" }).click();
  await page.getByRole("button", { name: "View accounts" }).click();
  const row = page.getByRole("row", { name: other.user.email });
  await row.getByRole("button", { name: /^Make admin/ }).click();
  await expectAccessible(page);
  await row.getByRole("button", { name: "Make admin" }).click();
  await expect(row).toContainText("Admin. Joined");

  await page.evaluate(() => {
    localStorage.clear();
  });
  await signIn(page, other);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Open admin" }).click();
  await expect(page.getByText("Finished setting up")).toBeVisible();
});

test("someone who isn't an admin sees no way in", async ({ page }) => {
  await openMeta(page, await createSettledUser("Quiet hour"));
  await expect(page.getByRole("button", { name: "Manage requests" })).toHaveCount(0);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open admin" })).toHaveCount(0);
  await page.goto("/admin/requests");
  await expect(page.getByLabel("Admin password")).toBeVisible();
});
