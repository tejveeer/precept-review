import { expect, test, type Locator } from "@playwright/test";
import { createSettledUser, signIn } from "./helpers";

test("each view has its own picture, and moving pictures cause no errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.text().startsWith("The picture stays still")) errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await signIn(page, await createSettledUser("Quiet hour"));
  await expect(page.getByTestId("picture-daisies")).toBeVisible();
  await page.getByRole("link", { name: "Week" }).click();
  await expect(page.getByTestId("picture-roses")).toBeVisible();
  await page.getByRole("link", { name: "Precepts" }).click();
  await expect(page.getByTestId("picture-tree")).toBeVisible();
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test("words and blocks of colour share one left edge", async ({ page }) => {
  await signIn(page, await createSettledUser("Quiet hour"));
  const title = await page.getByText("Quiet hour", { exact: true }).boundingBox();
  const stable = page.getByRole("button", { name: "Stable", exact: true });
  const edge = async (what: Locator) => (await what.boundingBox())?.x;
  expect(await edge(stable)).toBe(title?.x);
  expect(await edge(stable.getByText("Stable").first())).toBeCloseTo(title?.x ?? -1, 0);
  await stable.click();
  expect(await edge(stable)).toBe(title?.x);
});

test("an observation invites writing, and shows where you are without a box", async ({ page }) => {
  await signIn(page, await createSettledUser("Quiet hour"));
  const field = page.getByPlaceholder("Write an observation");
  await expect(field).toBeVisible();
  await field.focus();
  await expect(field).toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
  await field.fill("Kept it, just");
  await expect(field).toHaveValue("Kept it, just");
});
