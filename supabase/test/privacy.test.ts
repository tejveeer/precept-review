import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addPrecept, callChange, callSave, entry, today } from "./api";
import { as, createUser, errorFrom, owner, pool } from "./database";

const TABLES = ["profiles", "precepts", "precept_versions", "assessments"] as const;
const DENIED = "42501";
const BROKEN_LINK = "23503";

let ana: string;
let ben: string;
let anaVersion: { id: string; preceptId: string };
let benVersion: { id: string; preceptId: string };

beforeAll(async () => {
  [ana, ben] = [await createUser(), await createUser()];
  anaVersion = await addPrecept(ana, "Ana's precept");
  benVersion = await addPrecept(ben, "Ben's precept");
  await callSave(ana, today(), [entry(anaVersion.id, "fragile", "private")]);
  await callSave(ben, today(), [entry(benVersion.id)]);
});
afterAll(() => pool.end());

const everything = () =>
  Promise.all(TABLES.map((t) => owner(`select * from public.${t} where user_id = $1`, [ana])));

describe("another user", () => {
  it.each(TABLES)("sees only their own rows in %s", async (table) => {
    const rows = await as(ben, (q) => q(`select user_id from public.${table}`));
    expect(rows).toEqual([{ user_id: ben }]);
  });

  it("cannot change or delete anything", async () => {
    const before = await everything();
    for (const [table, set] of [
      ["profiles", "timezone = 'UTC'"],
      ["precepts", "position = 99"],
      ["precept_versions", "title = 'hacked'"],
      ["assessments", "status = 'breached'"],
    ]) {
      const changed = await as(ben, (q) =>
        q(`update public.${table ?? ""} set ${set ?? ""} where user_id = $1 returning 1`, [ana]),
      );
      expect(changed, table).toEqual([]);
      const error = await errorFrom(as(ben, (q) => q(`delete from public.${table ?? ""}`)));
      expect(error.code, table).toBe(DENIED);
    }
    expect(await everything()).toEqual(before);
  });

  it("cannot create rows for someone else, or give rows away", async () => {
    const attempts: [string, unknown[]][] = [
      ["insert into public.precepts (user_id, position) values ($1, 1)", [ana]],
      [
        "insert into public.precept_versions (user_id, precept_id, title) values ($1, $2, 'x')",
        [ana, anaVersion.preceptId],
      ],
      [
        "insert into public.assessments (user_id, version_id, date, status) values ($1, $2, '2020-01-01', 'stable')",
        [ana, anaVersion.id],
      ],
      ["update public.precepts set user_id = $1", [ana]],
      ["update public.profiles set user_id = $1", [ana]],
    ];
    for (const [sql, values] of attempts)
      expect((await errorFrom(as(ben, (q) => q(sql, values)))).code, sql).toBe(DENIED);
  });

  it("cannot link their own rows to someone else's", async () => {
    const attempts: [string, unknown[]][] = [
      [
        "insert into public.precept_versions (precept_id, title, effective_from, retired_on) values ($1, 'x', '2020-01-01', '2020-01-02')",
        [anaVersion.preceptId],
      ],
      [
        "insert into public.assessments (version_id, date, status) values ($1, '2020-01-01', 'stable')",
        [anaVersion.id],
      ],
      ["update public.assessments set version_id = $1, date = '2020-01-01'", [anaVersion.id]],
    ];
    for (const [sql, values] of attempts)
      expect((await errorFrom(as(ben, (q) => q(sql, values)))).code, sql).toBe(BROKEN_LINK);
  });

  it("cannot reach someone else's rows through the save functions", async () => {
    const before = await everything();
    const [seen] = await owner(
      "select title, boundary, effective_from, retired_on from public.precept_versions where id = $1",
      [anaVersion.id],
    );
    const calls = [
      () => callSave(ben, today(), [{ ...entry(anaVersion.id), expected_status: "fragile" }]),
      () =>
        callChange(ben, [
          { type: "retire", version_id: anaVersion.id, retired_on: "2999-01-01", expected: seen },
        ]),
      () =>
        callChange(ben, [
          { type: "update", version_id: anaVersion.id, title: "hacked", expected: seen },
        ]),
      () =>
        as(ben, (q) =>
          q("select public.reorder_precepts($1)", [[anaVersion.preceptId, benVersion.preceptId]]),
        ),
    ];
    for (const call of calls) expect((await errorFrom(call())).message).toBe("stale");
    expect(await everything()).toEqual(before);
  });
});

describe("someone signed out", () => {
  it("cannot read tables or call functions", async () => {
    for (const table of TABLES)
      expect((await errorFrom(as(null, (q) => q(`select * from public.${table}`)))).code).toBe(
        DENIED,
      );
    for (const call of [
      "public.save_day('2020-01-01', '[]')",
      "public.change_precepts('[]')",
      "public.reorder_precepts('{}')",
      "public.save_locked_day('2020-01-01', gen_random_uuid(), '[]')",
      "public.change_locked_precepts(gen_random_uuid(), '[]')",
      "public.set_journal_lock(gen_random_uuid(), null, '[]', '[]')",
      "public.add_device_journal(null, '[]', '[]')",
      "public.erase_my_data()",
      "public.delete_my_account()",
      "public.admin_unlock('x')",
      "public.admin_lock()",
      "public.admin_change_password('x', 'x')",
      "public.admin_accounts()",
      "public.admin_overview()",
      "public.admin_landing()",
      "public.admin_hours()",
      "public.report_error('x', '/', 'x')",
      "private.begin_save()",
    ])
      expect((await errorFrom(as(null, (q) => q(`select ${call}`)))).code, call).toBe(DENIED);
  });
});

// These keep later migrations honest: anything new must be protected too.
describe("everything in the API", () => {
  it("has row-level security on every table", async () => {
    const open = await owner(`
      select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`);
    expect(open).toEqual([]);
  });

  it("gives signed-out visitors no table, and only the function that needs the server's key", async () => {
    const tables = await owner(`
      select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm')
        and has_table_privilege('anon', oid, 'select, insert, update, delete')`);
    const functions = await owner(`
      select proname from pg_proc
      where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
        and has_function_privilege('anon', oid, 'execute')`);
    expect(tables).toEqual([]);
    expect(functions.map((f) => f["proname"]).sort()).toEqual(["count_landing", "time_zones"]);
  });

  it("runs only these functions with the owner's rights", async () => {
    const functions = await owner(`
      select proname from pg_proc
      where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosecdef
      order by proname`);
    expect(functions.map((f) => f["proname"])).toEqual([
      "add_comment",
      "add_request",
      "admin_accounts",
      "admin_change_password",
      "admin_hours",
      "admin_landing",
      "admin_lock",
      "admin_move_request",
      "admin_overview",
      "admin_publish_request",
      "admin_remove_comment",
      "admin_remove_image",
      "admin_remove_request",
      "admin_set_admin",
      "admin_unlock",
      "close_notices",
      "count_landing",
      "delete_my_account",
      "erase_my_data",
      "finish_check",
      "meta_image",
      "meta_news",
      "open_meta",
      "report_error",
      "request_comments",
      "start_check",
      "vote_request",
    ]);
  });
});

describe("deleting an account", () => {
  it("removes all of that user's data and nobody else's", async () => {
    const before = await everything();
    const gone = await createUser();
    const v = await addPrecept(gone, "Temporary");
    await callSave(gone, today(), [entry(v.id)]);
    await as(gone, (q) => q("select public.delete_my_account()"));
    expect(await owner("select 1 from auth.users where id = $1", [gone])).toEqual([]);
    // Pressing the button again after a lost connection is harmless.
    await as(gone, (q) => q("select public.delete_my_account()"));
    for (const table of TABLES)
      expect(await owner(`select 1 from public.${table} where user_id = $1`, [gone])).toEqual([]);
    expect(await everything()).toEqual(before);
  });

  it("takes every row that is someone's, apart from what they shared", async () => {
    const kept = await owner(`
      select conrelid::regclass::text as name from pg_constraint
      where confrelid = 'auth.users'::regclass and confdeltype <> 'c'
        and connamespace in ('public'::regnamespace, 'private'::regnamespace)
      order by name`);
    // What was shared in Meta stays, without its writer.
    expect(kept.map((k) => k["name"])).toEqual([
      "private.request_comments",
      "private.request_images",
      "private.requests",
    ]);
  });
});

describe("signing in with Google", () => {
  it("keeps the email but never the name or photo", async () => {
    const google = {
      sub: "123",
      email: "ana@example.test",
      email_verified: true,
      name: "Ana Example",
      full_name: "Ana Example",
      avatar_url: "https://example.test/ana.jpg",
      picture: "https://example.test/ana.jpg",
    };
    const kept = { sub: "123", email: "ana@example.test", email_verified: true };
    const user = await createUser();
    await owner("update auth.users set raw_user_meta_data = $2 where id = $1", [user, google]);
    await owner(
      "insert into auth.identities (provider_id, user_id, identity_data, provider) values ('123', $1, $2, 'google')",
      [user, google],
    );
    expect(
      await owner(
        `select u.raw_user_meta_data as "user", i.identity_data as identity
         from auth.users u join auth.identities i on i.user_id = u.id where u.id = $1`,
        [user],
      ),
    ).toEqual([{ user: kept, identity: kept }]);
    await owner("delete from auth.users where id = $1", [user]);
  });
});

describe("the time zone list", () => {
  it("offers only zones a profile accepts", async () => {
    const zones = await as(ben, (q) => q<{ zone: string }>("select public.time_zones() as zone"));
    const names = zones.map((z) => z.zone);
    expect(names).toContain("America/Toronto");
    expect(names).toContain("UTC");
    // The API returns at most 1,000 rows.
    expect(names.length).toBeLessThan(1000);
    expect(names.some((n) => n.startsWith("posix/"))).toBe(false);
  });
});

describe("erasing your own data", () => {
  it("removes everything you wrote, keeps your sign-in, and touches nobody else", async () => {
    const before = await everything();
    const eraser = await createUser();
    const v = await addPrecept(eraser, "Mine");
    await callSave(eraser, today(), [entry(v.id)]);
    await as(eraser, (q) => q("select public.erase_my_data()"));
    for (const table of TABLES)
      expect(await owner(`select 1 from public.${table} where user_id = $1`, [eraser])).toEqual([]);
    expect(await owner("select 1 from auth.users where id = $1", [eraser])).toHaveLength(1);
    expect(await everything()).toEqual(before);
    // They can start again.
    await as(eraser, (q) => q("insert into public.profiles (timezone) values ('UTC')"));
  });
});
