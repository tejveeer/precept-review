import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://precepts.me",
  // One small page, so its styles travel inside it.
  build: { inlineStylesheets: "always" },
  devToolbar: { enabled: false },
});
