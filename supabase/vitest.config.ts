import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: "test/setup.ts",
    testTimeout: 60_000,
    // The admin totals cover the whole database, so other files must not write meanwhile.
    fileParallelism: false,
  },
});
