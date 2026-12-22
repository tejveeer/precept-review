// Runs the whole app on this computer: `pnpm local`. Nothing here reaches the hosted database.
import { spawnSync } from "node:child_process";
import console from "node:console";
import process from "node:process";

/** Goes through a shell because pnpm is a script, not a program, on Windows. */
const run = (command, options = {}) =>
  spawnSync(command, { shell: true, stdio: "inherit", ...options });

function stop(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

if (run("docker info", { stdio: "ignore" }).status !== 0)
  stop("Docker isn't running. Install Docker Desktop from docker.com, open it, and try again.");

console.log("Starting the local database. The first time downloads it, which takes a few minutes.");
// Only the parts the app uses: the database, sign-in and the data API.
const unused =
  "realtime,storage-api,imgproxy,mailpit,studio,edge-runtime,logflare,vector,supavisor,postgres-meta";
if (run(`pnpm exec supabase start -x ${unused}`, { stdio: ["ignore", "ignore", "inherit"] }).status)
  stop("The local database didn't start. The reason is above.");
// A database kept from an earlier run may be missing newer tables.
if (run("pnpm exec supabase migration up").status)
  stop("The local database couldn't be updated. The reason is above.");

const status = run("pnpm exec supabase status -o env", {
  stdio: ["ignore", "pipe", "ignore"],
  encoding: "utf8",
}).stdout;
const read = (name) => new RegExp(`^${name}="?([^"\\r\\n]+)`, "m").exec(status)?.[1];
const url = read("API_URL");
const key = read("PUBLISHABLE_KEY") ?? read("ANON_KEY");
if (!url || !key) stop("The local database started, but its address couldn't be read.");

// Ctrl+C stops the app; this script stays just long enough to say what is left running.
process.on("SIGINT", () => undefined);
const app = run("pnpm --filter @precept-review/app web", {
  env: {
    ...process.env,
    EXPO_PUBLIC_SUPABASE_URL: url,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    // Shows a sign-in button that needs no Google account.
    EXPO_PUBLIC_LOCAL: "1",
  },
});
console.log("\nThe local database is still running. To stop it: pnpm local:stop");
process.exit(app.status ?? 0);
