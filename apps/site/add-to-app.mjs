// Puts the built page among the app's files, which are served together at precepts.me. The app keeps
// index.html, because every address without a file of its own opens it. `_redirects` in the app shows
// this page at the bare address.
import { cp, rename } from "node:fs/promises";
import { URL } from "node:url";

const app = new URL("../app/dist/", import.meta.url);
await rename(new URL("index.html", app), new URL("app.html.tmp", app));
await cp(new URL("dist/", import.meta.url), app, { recursive: true });
await rename(new URL("index.html", app), new URL("landing.html", app));
await rename(new URL("app.html.tmp", app), new URL("index.html", app));
