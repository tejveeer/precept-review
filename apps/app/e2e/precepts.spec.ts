import { addDays } from "@precept-review/core";
import { expect, test, type Page } from "@playwright/test";
import {
  api,
  createSettledUser,
  expectAccessible,
  get,
  review,
  signIn,
  today,
  type Session,
} from "./helpers";

async function openPrecepts(page: Page, session: Session) {
  await signIn(page, session);
  await page.getByRole("link", { name: "Precepts" }).click();
}
const item = (page: Page, title: string) => page.getByRole("group", { name: title, exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Save changes" }).click();
const status = (page: Page) => page.getByRole("status");
const titles = (page: Page) =>
  page.getByRole("group").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")));

interface Row {
  id: string;
  title: string;
  boundary: string | null;
  effective_from: string;
  retired_on: string | null;
}
const rows = async (session: Session) =>
  ((await get(session, "precept_versions?select=*")) as Row[]).sort((a, b) =>
    a.effective_from.localeCompare(b.effective_from),
  );

test("add, reword and set the boundary of precepts in one save", async ({ page }) => {
  const session = await createSettledUser(["One", "Two"]);
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Add precept" }).click();
  await item(page, "New precept").getByLabel("Title").fill("Three");
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Title").fill("First");
  await page.getByRole("button", { name: "Edit Two" }).click();
  await item(page, "Two").getByLabel("Boundary (optional)").fill("Stricter");
  await expect(page.getByText("3 unsaved changes")).toBeVisible();
  await expectAccessible(page);
  await save(page);
  await expect(status(page)).toContainText("Saved.");
  expect(await titles(page)).toEqual(["First", "Two", "Three"]);
  await expect(item(page, "Two")).toContainText("Stricter");

  const saved = await rows(session);
  expect(saved.map((r) => [r.title, r.boundary, r.effective_from, r.retired_on])).toEqual(
    expect.arrayContaining([
      ["First", null, "2026-01-01", null],
      ["Two", "Stricter", "2026-01-01", null],
      ["Three", null, today(), null],
    ]),
  );
  expect(saved).toHaveLength(3);
});

test("unsaved changes survive switching tabs, and can be discarded", async ({ page }) => {
  await openPrecepts(page, await createSettledUser("One"));
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Title").fill("Changed");
  await page.getByRole("link", { name: "Review" }).click();
  await page.getByRole("link", { name: "Precepts" }).click();
  await expect(item(page, "One").getByLabel("Title")).toHaveValue("Changed");
  await item(page, "One").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
});

test("remove a precept, with a chance to undo first", async ({ page }) => {
  await openPrecepts(page, await createSettledUser(["One", "Two"]));
  await page.getByRole("button", { name: "Remove One" }).click();
  await expect(item(page, "One")).toContainText("Past reviews are kept");
  await item(page, "One").getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Remove Two" }).click();
  await save(page);
  await expect(item(page, "Two")).toHaveCount(0);
  await expect(item(page, "One")).toBeVisible();
});

test("a change to a reviewed precept needs no questions and keeps its reviews", async ({
  page,
}) => {
  const session = await createSettledUser("One");
  await review(session, [addDays(today(), -1), today()]);
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Boundary (optional)").fill("Clearer");
  await save(page);
  await expect(status(page)).toContainText("Saved.");
  expect(await rows(session)).toMatchObject([{ boundary: "Clearer", retired_on: null }]);
  expect(await get(session, "assessments?select=id")).toHaveLength(2);
});

test("removing a precept already reviewed today keeps that review", async ({ page }) => {
  const session = await createSettledUser("One");
  await review(session, [today()]);
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Remove One" }).click();
  await save(page);
  await expect(item(page, "One")).toHaveCount(0);
  expect(await rows(session)).toMatchObject([{ retired_on: addDays(today(), 1) }]);
  await page.getByRole("link", { name: "Record" }).click();
  await expect(item(page, "One").getByRole("button", { name: "Stable" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("problems are explained and nothing is lost", async ({ page }) => {
  await openPrecepts(page, await createSettledUser(["One", "Two"], today()));
  await page.getByRole("button", { name: "Add precept" }).click();
  await save(page);
  await expect(page.getByRole("alert")).toHaveText("Enter a title for each precept.");
  await item(page, "New precept").getByLabel("Title").fill("one");
  await save(page);
  await expect(page.getByRole("alert")).toHaveText("Two precepts would be called “one”.");
  await item(page, "New precept").getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a change made on another device is caught, then shown", async ({ page }) => {
  const session = await createSettledUser("One");
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Boundary (optional)").fill("Mine");
  const [seen] = await rows(session);
  await api(session, "rpc/change_precepts", {
    operations: [
      {
        type: "update",
        version_id: seen?.id,
        title: "Uno",
        boundary: null,
        expected: {
          title: seen?.title,
          boundary: seen?.boundary,
          effective_from: seen?.effective_from,
          retired_on: seen?.retired_on,
        },
      },
    ],
  });
  await save(page);
  await expect(page.getByRole("alert")).toContainText("changed on another device");
  await expect(item(page, "Uno").getByLabel("Boundary (optional)")).toHaveValue("Mine");
});

test("reorder with the keyboard and by dragging", async ({ page }) => {
  await openPrecepts(page, await createSettledUser(["One", "Two", "Three"]));
  const one = page.getByRole("slider", { name: "Move One" });
  await one.press("ArrowUp");
  await expect(one).toHaveAttribute("aria-valuetext", "1 of 3");
  await one.press("ArrowDown");
  await expect(one).toHaveAttribute("aria-valuetext", "2 of 3");
  await page.waitForTimeout(300);
  await expectAccessible(page);

  const from = await page.getByTestId("drag-Three").boundingBox();
  const to = await page.getByTestId("drag-Two").boundingBox();
  if (!from || !to) throw new Error("No handles");
  await page.mouse.move(from.x + 20, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y, { steps: 5 });
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 10 });
  await page.mouse.up();
  // Saved as it is dropped, with nothing to press.
  await expect(page.getByRole("button", { name: /Save/ })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Move Three" })).toHaveAttribute(
    "aria-valuetext",
    "1 of 3",
  );
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(item(page, "Two")).toBeVisible();
  expect(await titles(page)).toEqual(["Three", "Two", "One"]);
});
