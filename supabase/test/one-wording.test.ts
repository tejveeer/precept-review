import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DATABASE_URL, owner, pool } from "./database";

// Runs the migration that joined versions against data from before it, in a database of its own.
const NAME = `one_wording_${String(process.pid)}`;
const MIGRATION = "20261222200000_one_wording.sql";
const USER = "00000000-0000-4000-8000-000000000001";
const address = new URL(DATABASE_URL);
address.pathname = `/${NAME}`;
let client: pg.Client;

beforeAll(async () => {
  await owner(`create database ${NAME} template template0`);
  client = new pg.Client({ connectionString: address.href });
  await client.connect();
  await client.query(await readFile(new URL("plain-postgres.sql", import.meta.url), "utf8"));
  const folder = new URL("../migrations/", import.meta.url);
  for (const file of (await readdir(folder)).sort())
    if (file < MIGRATION) await client.query(await readFile(new URL(file, folder), "utf8"));
}, 60_000);

afterAll(async () => {
  await client.end();
  await owner(`drop database ${NAME}`);
  await pool.end();
});

it("joins the versions of each precept and keeps every review", async () => {
  const today = "(now() at time zone 'UTC')::date";
  await client.query(`
    insert into auth.users (id) values ('${USER}');
    insert into public.profiles (user_id, timezone) values ('${USER}', 'UTC');
    create function pg_temp.add(
      place int, title text, boundary text, starts int, ends int, reviewed int[]
    ) returns void language plpgsql as $$
    declare
      precept uuid;
      version uuid;
    begin
      select id into precept from public.precepts where position = place;
      if precept is null then
        insert into public.precepts (user_id, position) values ('${USER}', place)
          returning id into precept;
      end if;
      insert into public.precept_versions
        (user_id, precept_id, title, boundary, effective_from, retired_on)
        values ('${USER}', precept, title, boundary, ${today} + starts, ${today} + ends)
        returning id into version;
      insert into public.assessments (user_id, version_id, date, status, observation)
        select '${USER}', version, ${today} + n, 'fragile', title || n from unnest(reviewed) n;
    end $$;
    -- Changed twice, the second time from tomorrow, as in the week that listed it twice.
    select pg_temp.add(1, 'Not killing', null, null, -3, '{-5,-4}');
    select pg_temp.add(1, 'Not killing', 'First', -3, 1, '{-1,0}');
    select pg_temp.add(1, 'Not killing', 'Second', 1, null, '{}');
    -- A change cancelled before it began: the earlier wording carries on.
    select pg_temp.add(2, 'Not stealing', 'Kept', -9, null, '{0}');
    select pg_temp.add(2, 'Not stealing', 'Cancelled', 4, 4, '{}');
    -- Changed, then removed.
    select pg_temp.add(3, 'Old', null, -9, -5, '{-6}');
    select pg_temp.add(3, 'Newer', null, -5, -2, '{-3}');
    -- Never changed.
    select pg_temp.add(4, 'Alone', null, -9, null, '{-1}');
    -- Due to start, and due to end, later on.
    select pg_temp.add(5, 'Soon', null, 6, null, '{}');
    select pg_temp.add(6, 'Ending', null, -9, 6, '{0}');
    -- Added and removed before it began.
    select pg_temp.add(7, 'Never', null, 4, 4, '{}');
  `);
  const reviews = `select date::text, status, observation from public.assessments order by 1, 3`;
  const before = await client.query(reviews);

  await client.query(
    await readFile(new URL(`../migrations/${MIGRATION}`, import.meta.url), "utf8"),
  );

  expect((await client.query(reviews)).rows).toEqual(before.rows);
  const { rows } = await client.query<Record<string, unknown>>(`
    select p.position, v.title, v.boundary, v.effective_from - ${today} as starts,
      v.retired_on - ${today} as ends,
      (select count(*)::int from public.assessments a where a.version_id = v.id) as reviews
    from public.precept_versions v join public.precepts p on p.id = v.precept_id
    order by p.position`);
  expect(rows.map((r) => Object.values(r))).toEqual([
    [1, "Not killing", "Second", null, null, 4],
    [2, "Not stealing", "Kept", -9, null, 1],
    [3, "Newer", null, -9, -2, 2],
    [4, "Alone", null, -9, null, 1],
    [5, "Soon", null, 0, null, 0],
    [6, "Ending", null, -9, 1, 1],
    [7, "Never", null, 0, 0, 0],
  ]);
});
