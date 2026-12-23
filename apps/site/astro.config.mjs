import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://precepts.me",
  // Small pages, so their styles travel inside them. Files such as privacy.html open at /privacy.
  build: { inlineStylesheets: "always", format: "file" },
  devToolbar: { enabled: false },
});
