import { expect, test, type Locator } from "@playwright/test";
import { createSettledUser, expectAccessible, signIn } from "./helpers";

test("each view has its own picture, and moving pictures cause no errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.text().startsWith("The picture stays still")) errors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await signIn(page, await createSettledUser("Quiet hour"));
  await expect(page.getByTestId("picture-daisies")).toBeVisible();
  await page.getByRole("link", { name: "Review" }).click();
  await expect(page.getByTestId("picture-roses")).toBeVisible();
  await page.getByRole("link", { name: "Precepts" }).click();
  await expect(page.getByTestId("picture-tree")).toBeVisible();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByTestId("picture-meadow")).toBeVisible();
  await page.getByRole("link", { name: /^Meta/ }).click();
  await expect(page.getByTestId("picture-blossom")).toBeVisible();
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

test("light or dark starts as the device's, can be chosen, and is kept", async ({ page }) => {
  const white = "rgb(255, 255, 255)";
  const black = "rgb(8, 9, 11)";
  await page.emulateMedia({ colorScheme: "light" });
  await signIn(page, await createSettledUser("Quiet hour"));
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", white);
  await page.getByRole("button", { name: "Use dark" }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", black);
  const title = page.getByRole("heading", { name: "Settings" });
  await expect(title).toHaveCSS("color", "rgb(241, 241, 238)");
  await expectAccessible(page);
  await page.reload();
  await expect(title).toHaveCSS("color", "rgb(241, 241, 238)");
  await expect(page.locator("body")).toHaveCSS("background-color", black);
  // The choice wins over the device.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByRole("button", { name: "Use light" }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", white);
  await expect(title).toHaveCSS("color", "rgb(11, 12, 14)");
});

test("a solid button gives under a press and comes back to its size", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const button = page.getByRole("button", { name: "Continue with Google" });
  const width = async () => (await button.locator("> div").boundingBox())?.width ?? 0;
  const rest = await width();
  await button.hover();
  await page.mouse.down();
  await expect.poll(width).toBeLessThan(rest * 0.98);
  // Let go elsewhere, so nothing is pressed.
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect.poll(width).toBeCloseTo(rest, 0);
});

test("the dot stays under its tab when the window changes size", async ({ page }) => {
  await signIn(page, await createSettledUser("Quiet hour"));
  const middle = async (what: Locator) => {
    const box = await what.boundingBox();
    return box ? box.x + box.width / 2 : -1;
  };
  for (const name of [/^Week/, /^Meta/]) {
    const tab = page.getByRole("link", { name });
    await tab.click();
    const apart = async () =>
      Math.abs((await middle(page.getByTestId("tab-dot"))) - (await middle(tab)));
    for (const width of [1280, 700, 390, 320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(apart).toBeLessThan(1);
      const box = await tab.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    }
  }
});
