import { addDays } from "@precept-review/core";
import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createSettledUser, expectAccessible, review, signIn, today } from "./helpers";

test("Export downloads every saved review and nobody else's", async ({ page }) => {
  await review(await createSettledUser("Someone else's"), [today()]);
  const session = await createSettledUser(["One", "Two"]);
  const days = [addDays(today(), -40), today()];
  await review(session, days);
  await signIn(page, session);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText("CSV")).toHaveCount(0);

  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export your data" }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe(`precepts-${today()}.csv`);
  const lines = (await readFile(await download.path(), "utf8")).split("\r\n");
  expect(lines.slice(1)).toEqual([
    ...days.flatMap((day) => ["One", "Two"].map((title) => `${day},${title},,Stable,,2026-01-01,`)),
    "",
  ]);
  await expect(page.getByRole("button", { name: "Export your data" })).toBeEnabled();
  await expectAccessible(page);
});

test("an export that can't be completed says so and downloads nothing", async ({ page }) => {
  await signIn(page, await createSettledUser("One"));
  await page.getByRole("link", { name: "Settings" }).click();
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.route("**/rest/v1/assessments*", (route) => route.abort());
  await page.getByRole("button", { name: "Export your data" }).click();
  // The data library retries for a few seconds first.
  await expect(page.getByRole("alert")).toContainText("Couldn’t connect", { timeout: 20_000 });
  expect(downloads).toBe(0);
});
