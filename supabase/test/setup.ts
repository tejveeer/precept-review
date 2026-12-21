import { readdir, readFile } from "node:fs/promises";
import { owner, pool } from "./database";

/** Supabase's local database arrives ready. Ordinary Postgres is prepared here. */
export default async function setup() {
  const [found] = await owner<{ ready: boolean }>(
    "select to_regclass('public.assessments') is not null as ready",
  );
  if (!found?.ready) {
    await pool.query(await readFile(new URL("plain-postgres.sql", import.meta.url), "utf8"));
    const folder = new URL("../migrations/", import.meta.url);
    for (const file of (await readdir(folder)).sort())
      await pool.query(await readFile(new URL(file, folder), "utf8"));
  }
  await pool.end();
}
