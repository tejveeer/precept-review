import { addDays } from "@precept-review/core";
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

const item = (page: Page, title: string) => page.getByRole("group", { name: title, exact: true });
const press = (page: Page, title: string, status: string) =>
  item(page, title).getByRole("button", { name: status }).click();
const pressed = (page: Page, title: string, status: string) =>
  expect(item(page, title).getByRole("button", { name: status })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
const note = (page: Page, title: string) => page.getByLabel(`${title} observation`);
const save = (page: Page) => page.getByRole("button", { name: "Save review" }).click();

interface Row {
  version_id: string;
  date: string;
  status: string;
  observation: string | null;
}
const saved = async (session: Session) =>
  ((await get(session, "assessments?select=version_id,date,status,observation")) as Row[]).sort(
    (a, b) => a.date.localeCompare(b.date) || a.status.localeCompare(b.status),
  );
const versionIds = async (session: Session) =>
  Object.fromEntries(
    (
      (await get(session, "precept_versions?select=id,title")) as { id: string; title: string }[]
    ).map((v) => [v.title, v.id]),
  );

test("review today: statuses, an observation, and nothing inferred", async ({ page }) => {
  const session = await createSettledUser(["One", "Two", "Three"]);
  await signIn(page, session);
  await expect(page.getByRole("heading", { name: /^Today, / })).toBeVisible();
  await expect(page.getByText("3 not assessed")).toBeVisible();
  await expectAccessible(page);

  await press(page, "One", "Stable");
  await press(page, "Two", "Fragile");
  await note(page, "Two").fill("  Close call at lunch ");
  await expect(page.getByText("2 unsaved changes")).toBeVisible();
  await save(page);
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await expect(page.getByText("1 not assessed")).toBeVisible();

  const ids = await versionIds(session);
  expect(await saved(session)).toEqual([
    {
      version_id: ids["Two"],
      date: today(),
      status: "fragile",
      observation: "Close call at lunch",
    },
    { version_id: ids["One"], date: today(), status: "stable", observation: null },
  ]);
  await page.reload();
  await pressed(page, "Two", "Fragile");
  await expect(note(page, "Two")).toHaveValue("Close call at lunch");
});

test("a long observation folds to two lines until it is selected", async ({ page }) => {
  await signIn(page, await createSettledUser(["One", "Two"]));
  const field = note(page, "One");
  const height = async () => (await field.boundingBox())?.height ?? 0;
  const long = Array.from({ length: 8 }, (_, i) => `Paragraph ${i} of what happened.`).join("\n\n");
  await field.fill(long);
  await expect.poll(height).toBeGreaterThan(300);
  // The first press on something below still lands, although the field above it then folds.
  await press(page, "Two", "Stable");
  await pressed(page, "Two", "Stable");
  await expect.poll(height).toBeLessThan(75);
  await expect(field).toHaveValue(long);
  await expectAccessible(page);
  await field.click();
  await expect.poll(height).toBeGreaterThan(300);
});

test("an observation needs a status, and the precept is named", async ({ page }) => {
  await signIn(page, await createSettledUser(["One", "Two"]));
  await note(page, "Two").fill("Something happened");
  await save(page);
  await expect(page.getByRole("alert")).toHaveText(
    "Choose a status for Two to keep the observation.",
  );
  await press(page, "Two", "Breached");
  await save(page);
  await expect(page.getByRole("status")).toHaveText("Saved.");
});

test("pressing a status again clears it, unless it is already saved", async ({ page }) => {
  await signIn(page, await createSettledUser("One"));
  await press(page, "One", "Fragile");
  await press(page, "One", "Fragile");
  await expect(item(page, "One").getByRole("button", { name: "Fragile" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await press(page, "One", "Fragile");
  await save(page);
  await press(page, "One", "Fragile");
  await pressed(page, "One", "Fragile");
});

test("moving between days and tabs keeps unsaved work", async ({ page }) => {
  await signIn(page, await createSettledUser(["One"], addDays(today(), -10)));
  await expect(page.getByRole("button", { name: "Next day" })).toBeDisabled();
  await press(page, "One", "Breached");
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page.getByRole("heading", { name: /^Yesterday, / })).toBeVisible();
  await press(page, "One", "Stable");
  await page.getByRole("link", { name: "Precepts" }).click();
  await page.getByRole("link", { name: "Record" }).click();
  await pressed(page, "One", "Stable");
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("button", { name: "Today" }).click();
  await pressed(page, "One", "Breached");
});

test("a day only lists the precepts that applied then", async ({ page }) => {
  const session = await createSettledUser(["Old"], addDays(today(), -10));
  await api(session, "rpc/change_precepts", {
    operations: [{ type: "create", title: "New", boundary: null, effective_from: today() }],
  });
  await signIn(page, session);
  await expect(item(page, "New")).toBeVisible();
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(item(page, "Old")).toBeVisible();
  await expect(item(page, "New")).toHaveCount(0);
});

test("a review saved on another device is never overwritten", async ({ page }) => {
  const session = await createSettledUser(["One", "Two"]);
  await signIn(page, session);
  await press(page, "One", "Stable");
  await note(page, "One").fill("Mine");
  const ids = await versionIds(session);
  await api(session, "rpc/save_day", {
    day: today(),
    entries: [{ version_id: ids["One"], status: "breached", observation: "Theirs" }],
  });
  await save(page);
  await expect(page.getByRole("alert")).toContainText("One changed on another device");
  expect(await saved(session)).toMatchObject([{ status: "breached", observation: "Theirs" }]);
  await pressed(page, "One", "Stable");
  await expect(note(page, "One")).toHaveValue("Mine");
  await save(page);
  await expect(page.getByRole("status")).toHaveText("Saved.");
  expect(await saved(session)).toMatchObject([{ status: "stable", observation: "Mine" }]);
});
