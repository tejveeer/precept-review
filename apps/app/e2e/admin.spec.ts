import { expect, test } from "@playwright/test";
import {
  api,
  createSettledUser,
  expectAccessible,
  review,
  signIn,
  today,
  type Session,
} from "./helpers";

// Set by supabase/initial-admin-password.sql before the tests run.
const PASSWORD = "browser-tests-only";

test("the admin page opens only with the password", async ({ page }) => {
  await signIn(page, await createSettledUser("Quiet hour"));
  await expect(page.getByText("Quiet hour")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByLabel("Admin password")).toBeVisible();
  await expect(page.getByText("Finished setting up")).toHaveCount(0);
  await expectAccessible(page);

  await page.getByLabel("Admin password").fill("not the password");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("alert")).toHaveText("That password isn’t right.");
  await expect(page.getByText("Finished setting up")).toHaveCount(0);

  await page.getByLabel("Admin password").fill(PASSWORD);
  await page.getByLabel("Admin password").press("Enter");
  await expect(page.getByText("Finished setting up")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Finished setting up")).toBeVisible();

  await page.getByRole("button", { name: "Lock this page" }).click();
  await expect(page.getByLabel("Admin password")).toBeVisible();
});

async function openAdmin(page: Parameters<typeof signIn>[0], session: Session) {
  await api(session, "rpc/admin_unlock", { password: PASSWORD });
  await signIn(page, session);
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin", exact: true })).toBeVisible();
}

test("it shows activity and unexpected errors, but nothing people wrote", async ({ page }) => {
  const session = await createSettledUser("Quiet hour");
  await review(session, [today()]);
  // An error the app does not expect, while it loads the day.
  await page.route("**/rest/v1/assessments?*", (route) =>
    route.fulfill({
      status: 400,
      json: { code: "XX001", message: "Quiet hour" },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const reported = page.waitForResponse("**/rpc/report_error");
  await signIn(page, session);
  await expect(page.getByRole("alert")).toHaveText("Something went wrong. Try again.");
  const report = await reported;
  expect(report.ok()).toBe(true);
  expect(report.request().postDataJSON()).toEqual({
    code: "XX001",
    place: "/day",
    build: "local",
  });

  await api(session, "rpc/admin_unlock", { password: PASSWORD });
  await page.goto("/admin");
  await expect(
    page.getByRole("table", { name: "Last 14 days", exact: true }).getByRole("row"),
  ).toHaveCount(15);
  await expect(page.getByRole("row", { name: /^XX001 \/day/ })).toBeVisible();
  await expect(page.getByText("Quiet hour")).toHaveCount(0);
  await expectAccessible(page);
});

test("the password can be changed", async ({ page }) => {
  await openAdmin(page, await createSettledUser("Quiet hour"));
  await page.getByRole("button", { name: "Change password" }).click();
  await page.getByLabel("Current password").fill("not the password");
  await page.getByLabel("New password").fill("another invented one");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("alert")).toHaveText("That password isn’t right.");
  await expectAccessible(page);

  // Every test shares one password, so the change itself is checked in the database tests.
  await page.route("**/rpc/admin_change_password", (route) =>
    route.fulfill({ json: "ok", headers: { "access-control-allow-origin": "*" } }),
  );
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Password changed." })).toBeVisible();
  await expect(page.getByLabel("Current password")).toHaveCount(0);
});

test("the accounts page shows who is active, but nothing they wrote", async ({ page }) => {
  const session = await createSettledUser("Quiet hour");
  await review(session, [today()]);
  await openAdmin(page, session);
  await page.getByRole("button", { name: "View accounts" }).click();
  await expect(page.getByRole("heading", { name: "Accounts", exact: true })).toBeVisible();
  const row = page.getByRole("row", { name: session.user.email });
  await expect(row).toContainText("Joined");
  await expect(row).toContainText(/1$/);
  await expect(page.getByText("Quiet hour")).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByText("Finished setting up")).toBeVisible();
});

test("the accounts page needs the password too", async ({ page }) => {
  const session = await createSettledUser("Quiet hour");
  await signIn(page, session);
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
  await page.goto("/admin/accounts");
  await expect(page.getByLabel("Admin password")).toBeVisible();
  await expect(page.getByText(session.user.email)).toHaveCount(0);
});
