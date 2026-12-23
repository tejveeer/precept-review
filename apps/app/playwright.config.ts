import { defineConfig, devices } from "@playwright/test";

const port = 8081;

/** Runs the built app against a local Supabase. Build it first with `pnpm build:web`. */
export default defineConfig({
  globalSetup: "./e2e/setup.ts",
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    // The pictures hold still, so they do not slow the tests down.
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], colorScheme: "dark" } },
  ],
  webServer: {
    command: `node e2e/serve.mjs ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env["CI"],
  },
});
