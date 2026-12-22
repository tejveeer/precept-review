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
const applyFrom = (page: Page) => page.getByLabel("Changes apply from");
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

test("add, reword and change the meaning of precepts in one save", async ({ page }) => {
  const session = await createSettledUser(["One", "Two"]);
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Add precept" }).click();
  await item(page, "New precept").getByLabel("Title").fill("Three");
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Title").fill("First");
  await item(page, "One").getByRole("checkbox").click();
  await page.getByRole("button", { name: "Edit Two" }).click();
  await item(page, "Two").getByLabel("Boundary (optional)").fill("Stricter");
  await expect(applyFrom(page)).toHaveValue(today());
  await expectAccessible(page);
  await save(page);
  await expect(status(page)).toContainText("Saved. Changes apply from");
  expect(await titles(page)).toEqual(["First", "Two", "Three"]);

  const saved = await rows(session);
  expect(saved.map((r) => [r.title, r.boundary, r.effective_from, r.retired_on])).toEqual(
    expect.arrayContaining([
      ["First", null, "2026-01-01", null],
      ["Two", null, "2026-01-01", today()],
      ["Two", "Stricter", today(), null],
      ["Three", null, today(), null],
    ]),
  );
  expect(saved).toHaveLength(4);
});

test("unsaved changes survive switching tabs, and can be discarded", async ({ page }) => {
  await openPrecepts(page, await createSettledUser("One"));
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Title").fill("Changed");
  await page.getByRole("link", { name: "Week" }).click();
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

test("a change to days already reviewed asks what they meant: move them", async ({ page }) => {
  const session = await createSettledUser("One");
  await review(session, [addDays(today(), -1), today()]);
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Edit One" }).click();
  // Today is already reviewed, so tomorrow is suggested.
  await expect(applyFrom(page)).toHaveValue(addDays(today(), 1));
  await item(page, "One").getByLabel("Boundary (optional)").fill("New meaning");
  await applyFrom(page).fill(addDays(today(), -1));
  await save(page);
  await expect(status(page)).toContainText("One (2 days)");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yes, move them to the new version" }).click();
  await expect(status(page)).toContainText("Saved.");
  const [, next] = await rows(session);
  const moved = (await get(session, "assessments?select=version_id")) as { version_id: string }[];
  expect(moved.map((a) => a.version_id)).toEqual([next?.id, next?.id]);
});

test("a change to days already reviewed asks what they meant: start later", async ({ page }) => {
  const session = await createSettledUser("One");
  await review(session, [today()]);
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Boundary (optional)").fill("New meaning");
  await applyFrom(page).fill(today());
  await save(page);
  await page.getByRole("button", { name: /^No, start on/ }).click();
  await expect(status(page)).toContainText("Saved.");
  const tomorrow = addDays(today(), 1);
  expect((await rows(session)).map((r) => [r.effective_from, r.retired_on])).toEqual([
    ["2026-01-01", tomorrow],
    [tomorrow, null],
  ]);

  // The upcoming change can be cancelled, which brings the original back.
  await expect(page.getByText(/^Starts/)).toBeVisible();
  await page.getByRole("button", { name: "Remove One" }).click();
  await expect(page.getByText("the current version will carry on")).toBeVisible();
  await save(page);
  await expect(page.getByText(/^Starts/)).toHaveCount(0);
  await expect(page.getByText(/^Since/)).toBeVisible();
});

test("removing a precept never loses its reviews", async ({ page }) => {
  const session = await createSettledUser("One");
  await review(session, [today()]);
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Remove One" }).click();
  await applyFrom(page).fill(addDays(today(), -3));
  await save(page);
  await expect(status(page)).toContainText("You have already reviewed One");
  await page.getByRole("button", { name: /^Remove from/ }).click();
  await expect(page.getByText(/^Until/)).toBeVisible();
  expect(await rows(session)).toMatchObject([{ retired_on: addDays(today(), 1) }]);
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
  await page.getByRole("button", { name: "Remove Two" }).click();
  await applyFrom(page).fill(addDays(today(), -2));
  await save(page);
  await expect(page.getByRole("alert")).toContainText("Two started on");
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

test("never saves with a date other than the one shown", async ({ page }) => {
  const session = await createSettledUser("One");
  await openPrecepts(page, session);
  await page.getByRole("button", { name: "Edit One" }).click();
  await item(page, "One").getByLabel("Boundary (optional)").fill("New meaning");
  await expect(applyFrom(page)).toHaveValue(today());
  await review(session, [today()]);
  await save(page);
  await expect(page.getByRole("alert")).toContainText("Save again to confirm");
  await expect(applyFrom(page)).toHaveValue(addDays(today(), 1));
  expect(await rows(session)).toHaveLength(1);
  await save(page);
  await expect(status(page)).toContainText("Saved.");
});

test("reorder with the keyboard and by dragging", async ({ page }) => {
  await openPrecepts(page, await createSettledUser(["One", "Two", "Three"]));
  await page.getByRole("button", { name: "Reorder" }).click();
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
  await page.getByRole("button", { name: "Save order" }).click();
  await expect(page.getByRole("heading", { name: "In effect now" })).toBeVisible();
  expect(await titles(page)).toEqual(["Three", "Two", "One"]);
  await page.reload();
  await expect(item(page, "Two")).toBeVisible();
  expect(await titles(page)).toEqual(["Three", "Two", "One"]);
});
