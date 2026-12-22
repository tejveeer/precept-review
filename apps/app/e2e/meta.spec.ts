import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  api,
  createSettledUser,
  expectAccessible,
  signIn,
  signInSuperadmin,
  type Session,
} from "./helpers";

// Requests are shared by everyone, and tests run at the same time, so each uses its own words.
const words = (about: string) => `${about} ${randomUUID().slice(0, 8)}`;
const request = (page: Page | Locator, body: string) =>
  page.getByRole("group", { name: body, exact: true });
const part = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

async function createAdmin(): Promise<Session> {
  const session = await createSettledUser("Quiet hour");
  await api(await signInSuperadmin(), "rpc/admin_set_admin", {
    account: session.user.id,
    admin: true,
  });
  return session;
}

/** Makes a request public, as the check does. There is no AI in these tests. */
const publish = async (id: string, body: string) =>
  api(await createAdmin(), "rpc/admin_publish_request", { request: id, body });

async function addPublic(session: Session, kind: string, body: string) {
  await publish((await api(session, "rpc/add_request", { kind, body })) as string, body);
}

async function openMeta(page: Page, session: Session) {
  await signIn(page, session);
  await page.getByRole("link", { name: /^Meta/ }).click();
  await expect(page.getByRole("heading", { name: "Meta" })).toBeVisible();
}

async function send(page: Page, kind: string, body: string) {
  await page.getByRole("button", { name: "Make a request" }).click();
  await page.getByRole("button", { name: kind, exact: true }).click();
  await page.getByRole("textbox", { name: "Your request" }).fill(body);
  await page.getByRole("button", { name: "Send" }).click();
}

/** Makes a request that passes the check, in new wording. */
async function ask(page: Page, kind: string, body: string) {
  await page.route("**/api/check-request", async (route) => {
    expect(route.request().headers()["authorization"]).toMatch(/^Bearer ./);
    await publish((route.request().postDataJSON() as { request: string }).request, body);
    await route.fulfill({ json: { published: true } });
  });
  await send(page, kind, `damn ${body}`);
  await expect(request(page, body)).toBeVisible();
  await expect(page.getByText("An admin will read it")).toHaveCount(0);
}

test("a request can be made and upvoted, not taken back, and shows no one's identity", async ({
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
  await expect(request(page, body).getByRole("button")).toHaveCount(1);
});

test("a request that isn't let through waits for an admin, who can correct and publish it", async ({
  page,
  browser,
}) => {
  const body = words("Held back");
  await openMeta(page, await createSettledUser("Quiet hour"));
  await send(page, "Feature", body);
  await expect(page.getByText("An admin will read it")).toBeVisible();
  await expect(request(page, body)).toHaveCount(0);
  await expect(part(page, "To review")).toHaveCount(0);
  await expectAccessible(page);

  const admins = await (await browser.newContext()).newPage();
  await signIn(admins, await createAdmin());
  await admins.getByRole("link", { name: /^Meta, \d+ new$/ }).click();
  const waiting = request(part(admins, "To review"), body);
  await expect(waiting).toContainText("Not checked by AI.");
  await expectAccessible(admins);
  const corrected = words("Corrected");
  await waiting.getByRole("textbox").fill(corrected);
  await waiting.getByRole("button", { name: "Publish" }).click();
  await expect(request(part(admins, "Requests"), corrected)).toBeVisible();
  await admins.context().close();

  await page.reload();
  await expect(request(page, corrected)).toContainText("Feature, yours");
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
  await addPublic(maker, "bug", body);
  const bystander = await createSettledUser("Quiet hour");

  await openMeta(page, await createAdmin());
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
  // It floats at the top of a phone, and at the bottom of a wide screen, clear of the tabs.
  const card = await popup.boundingBox();
  const size = makers.viewportSize();
  if (!card || !size) throw new Error("Nothing to measure");
  const wide = size.width >= 1000;
  expect(wide ? size.height - card.y - card.height : card.y).toBeLessThan(40);
  expect(card.height).toBeLessThan(80);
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

test("the superadmin can make another account an admin, who needs no password", async ({
  page,
}) => {
  const other = await createSettledUser("Quiet hour");
  await signIn(page, await signInSuperadmin());
  await page.getByRole("link", { name: /^Meta/ }).click();
  await page.getByRole("button", { name: "Observability" }).click();
  await expect(page.getByRole("link", { name: /^Meta/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Requests", exact: true }).click();
  await expect(page.getByRole("button", { name: "Make a request" })).toBeVisible();
  await page.getByRole("button", { name: "Observability" }).click();
  await expect(page.getByText("Finished setting up")).toBeVisible();
  await expectAccessible(page);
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
  await page.getByRole("link", { name: /^Meta/ }).click();
  await page.getByRole("button", { name: "Observability" }).click();
  await expect(page.getByText("Finished setting up")).toBeVisible();
  // An admin sees accounts, but can't choose admins.
  await page.getByRole("button", { name: "View accounts" }).click();
  await expect(row).toContainText("Admin. Joined");
  await expect(page.getByRole("button", { name: /admin/i })).toHaveCount(0);
});

test("someone who isn't an admin sees no switch and no controls", async ({ page }) => {
  const body = words("Not mine");
  await addPublic(await createSettledUser("Quiet hour"), "other", body);
  await openMeta(page, await createSettledUser("Quiet hour"));
  await expect(request(page, body)).toBeVisible();
  await expect(request(page, body).getByRole("button")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Observability" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByLabel("Admin password")).toBeVisible();
});
