import { randomUUID } from "node:crypto";
import { addDays } from "@precept-review/core";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addPrecept, callSave, entry, today } from "./api";
import { as, createUser, errorFrom, owner, pool } from "./database";

const DENIED = "42501";
const BROKEN_CHECK = "23514";
const PASSWORD = "first invented password";
const OTHER = "second invented password";

interface Overview extends Record<string, unknown> {
  initial_password: boolean;
  accounts: number;
  set_up: number;
  reviewed_this_week: number;
  days: {
    date: string;
    new_accounts: number;
    people: number;
    people_before: number;
    retained: number;
    assessments: number;
  }[];
  errors: { code: string; place: string; build: string; count: number }[];
}

const call = async <T = string>(user: string | null, session: string, sql: string, values = [""]) =>
  (
    await as(
      user,
      (q) => q<{ result: T }>(`select public.${sql} as result`, sql.includes("$") ? values : []),
      session,
    )
  )[0]?.result as T;
const unlock = (user: string, session: string, password = PASSWORD) =>
  call(user, session, "admin_unlock($1)", [password]);
const overview = (user: string, session: string) =>
  call<Overview>(user, session, "admin_overview()");
const setInitial = (password: string) =>
  owner("select private.set_initial_admin_password($1)", [password]);
const report = (user: string | null, code: string, place = "/day", build = "abc1234") =>
  call(user, "any", "report_error($1, $2, $3)", [code, place, build]);

let user: string;
let session: string;

beforeEach(async () => {
  await owner("delete from private.admin_password");
  await owner("delete from private.app_errors");
  await setInitial(PASSWORD);
  user = await createUser();
  session = randomUUID();
});
afterAll(async () => {
  await owner("delete from private.admin_password");
  await pool.end();
});

describe("opening the admin page", () => {
  it("needs the password, on each sign-in", async () => {
    expect((await errorFrom(overview(user, session))).message).toBe("admin_locked");
    expect(await unlock(user, session, "not the password")).toBe("wrong");
    expect((await errorFrom(overview(user, session))).message).toBe("admin_locked");
    expect(await unlock(user, session)).toBe("ok");
    expect((await overview(user, session)).initial_password).toBe(true);

    expect((await errorFrom(overview(user, randomUUID()))).message).toBe("admin_locked");
    const other = await createUser();
    expect((await errorFrom(overview(other, session))).message).toBe("admin_locked");

    await call(user, session, "admin_lock()");
    expect((await errorFrom(overview(user, session))).message).toBe("admin_locked");
  });

  it("closes by itself", async () => {
    await unlock(user, session);
    await owner("update private.admin_sessions set expires_at = now() where session_id = $1", [
      session,
    ]);
    expect((await errorFrom(overview(user, session))).message).toBe("admin_locked");
  });

  it("stays closed while no password is set", async () => {
    await owner("delete from private.admin_password");
    expect(await unlock(user, session)).toBe("not_set");
    expect((await errorFrom(overview(user, session))).message).toBe("admin_locked");
  });

  it("limits attempts, even at the same time, without locking out anyone else", async () => {
    const tries = await Promise.all(
      Array.from({ length: 8 }, () => unlock(user, session, "a wrong password")),
    );
    expect(tries.filter((t) => t === "wrong")).toHaveLength(5);
    expect(tries.filter((t) => t === "wait")).toHaveLength(3);
    expect(await unlock(user, session)).toBe("wait");
    expect(await unlock(await createUser(), randomUUID())).toBe("ok");

    await owner(
      "update private.admin_attempts set since = now() - interval '16 minutes' where user_id = $1",
      [user],
    );
    expect(await unlock(user, session)).toBe("ok");
  });
});

describe("the admin password", () => {
  const change = (current: string, next: string) =>
    call(user, session, "admin_change_password($1, $2)", [current, next]);

  it("can be changed by someone who has the page open and knows it", async () => {
    expect((await errorFrom(change(PASSWORD, OTHER))).message).toBe("admin_locked");
    const elsewhere = randomUUID();
    await unlock(user, elsewhere);
    await unlock(user, session);
    expect(await change("not the password", OTHER)).toBe("wrong");
    expect(await change(PASSWORD, OTHER)).toBe("ok");

    expect((await overview(user, session)).initial_password).toBe(false);
    expect((await errorFrom(overview(user, elsewhere))).message).toBe("admin_locked");
    expect(await unlock(user, elsewhere, PASSWORD)).toBe("wrong");
    expect(await unlock(user, elsewhere, OTHER)).toBe("ok");
  });

  it("is not reset by the next deployment", async () => {
    await unlock(user, session);
    await change(PASSWORD, OTHER);
    await setInitial(PASSWORD);
    expect(await unlock(user, session, PASSWORD)).toBe("wrong");
  });

  it("can be any length, and all of it counts, but it cannot be empty", async () => {
    await unlock(user, session);
    const long = "é".repeat(200);
    expect(await change(PASSWORD, long)).toBe("ok");
    expect(await unlock(user, session, long.slice(0, -1))).toBe("wrong");
    expect(await change(long, "x")).toBe("ok");
    expect(await unlock(user, session, "x")).toBe("ok");
    expect((await errorFrom(change("x", ""))).message).toBe("invalid_password");

    await owner("delete from private.admin_password");
    expect((await errorFrom(setInitial(""))).message).toBe("invalid_password");
    await setInitial("y");
    expect(await unlock(user, session, "y")).toBe("ok");
  });

  it("is stored only as a hash", async () => {
    const [row] = await owner<{ hash: string }>("select hash from private.admin_password");
    expect(row?.hash).toMatch(/^\$2a\$12\$/);
  });
});

describe("the overview", () => {
  it("counts people and reviews, and shows nothing anyone wrote", async () => {
    await unlock(user, session);
    const before = await overview(user, session);

    const writer = await createUser();
    const v = await addPrecept(writer, "Secret title");
    await callSave(writer, today(), [entry(v.id, "breached", "Secret observation")]);
    await createUser(null);

    const after = await overview(user, session);
    expect(after.accounts).toBe(before.accounts + 2);
    expect(after.set_up).toBe(before.set_up + 1);
    expect(after.reviewed_this_week).toBe(before.reviewed_this_week + 1);
    expect(after.days).toHaveLength(14);
    expect(after.days[0]).toEqual({
      date: today(),
      new_accounts: (before.days[0]?.new_accounts ?? 0) + 2,
      people: (before.days[0]?.people ?? 0) + 1,
      people_before: before.days[0]?.people_before,
      retained: before.days[0]?.retained,
      assessments: (before.days[0]?.assessments ?? 0) + 1,
    });
    expect(JSON.stringify(after)).not.toMatch(/secret|breached|@example/i);
  });

  it("counts as retained whoever reviewed on a day and the day before", async () => {
    await unlock(user, session);
    const before = await overview(user, session);
    // Saves a review for each day given, on that day. Days are counted back from today.
    const reviewer = async (...daysAgo: number[]) => {
      const id = await createUser();
      const v = await addPrecept(id, "Quiet hour", addDays(today(), -20));
      for (const n of daysAgo) {
        const day = addDays(today(), -n);
        await callSave(id, day, [entry(v.id)]);
        await owner(
          `update public.assessments
            set created_at = ($3::date + time '12:00') at time zone 'America/Toronto'
            where user_id = $1 and date = $2`,
          [id, day, day],
        );
      }
    };
    await reviewer(0, 1);
    await reviewer(1);
    await reviewer(0);
    await reviewer(0, 2);
    await reviewer(13, 14);

    const { days } = await overview(user, session);
    const added = (n: number) => [
      (days[n]?.people_before ?? 0) - (before.days[n]?.people_before ?? 0),
      (days[n]?.retained ?? 0) - (before.days[n]?.retained ?? 0),
    ];
    expect(added(0)).toEqual([2, 1]);
    expect(added(1)).toEqual([1, 0]);
    expect(added(2)).toEqual([0, 0]);
    // The first day shown still looks at the day before it.
    expect(added(13)).toEqual([1, 1]);
  });
});

describe("the landing page counts", () => {
  const KEY = "invented server key";
  type Day = { date: string; counts: Record<string, number> };
  const landing = () => call<Day[]>(user, session, "admin_landing()");
  const count = (events: string[], who: string | null = null, key = KEY) =>
    as(who, (q) => q("select public.count_landing($1, $2)", [key, events]));

  beforeEach(async () => {
    await owner("delete from private.landing_counts");
    await owner("select private.set_review_key($1)", [KEY]);
  });

  it("adds up visits, each event once a visit", async () => {
    await unlock(user, session);
    await Promise.all([count(["visit", "start", "start"]), count(["visit"])]);
    await owner(`insert into private.landing_counts (hour, event, count) values
      (date_trunc('hour', now() - interval '1 day'), 'visit', 7),
      (date_trunc('hour', now() - interval '20 days'), 'visit', 9)`);
    const days = await landing();
    expect(days).toHaveLength(14);
    expect(days[0]).toEqual({ date: today(), counts: { visit: 2, start: 1 } });
    expect(days[1]).toEqual({ date: addDays(today(), -1), counts: { visit: 7 } });
  });

  it("shows the last 24 hours, up to now, with who joined", async () => {
    type Hour = { at: string; visits: number; starts: number; new_accounts: number };
    const hours = () => call<Hour[]>(user, session, "admin_hours()");
    await unlock(user, session);
    const before = await hours();
    await count(["visit", "start"]);
    await count(["visit"]);
    const joined = await createUser();
    await owner("update auth.users set created_at = now() - interval '5 hours' where id = $1", [
      joined,
    ]);
    await owner(`insert into private.landing_counts (hour, event, count) values
      (date_trunc('hour', now() - interval '23 hours'), 'visit', 7),
      (date_trunc('hour', now() - interval '24 hours'), 'visit', 9)`);
    const after = await hours();
    expect(after).toHaveLength(24);
    expect(after.map((h) => h.visits)).toEqual([7, ...Array<number>(22).fill(0), 2]);
    expect(after.at(-1)?.starts).toBe(1);
    expect(Date.now() - Date.parse(after.at(-1)?.at ?? "")).toBeLessThan(3_600_000);
    expect(after.at(-6)?.new_accounts).toBe((before.at(-6)?.new_accounts ?? 0) + 1);
  });

  it("shows them only to admins", async () => {
    expect((await errorFrom(landing())).message).toBe("admin_locked");
    expect((await errorFrom(call(user, session, "admin_hours()"))).message).toBe("admin_locked");
  });

  it("takes them only from the server, and only the names it knows", async () => {
    expect((await errorFrom(count(["visit"], null, "a guess"))).message).toBe("wrong_key");
    expect((await errorFrom(count(["visit"], user))).code).toBe(DENIED);
    expect((await errorFrom(count(["visit", "someone@example.test"]))).code).toBe(BROKEN_CHECK);
    expect(await owner("select 1 from private.landing_counts")).toEqual([]);
  });

  it("go after a year", async () => {
    await owner(`insert into private.landing_counts (hour, event)
      values (now() - interval '367 days', 'visit')`);
    await count(["visit"]);
    expect(await owner("select count from private.landing_counts")).toEqual([{ count: 1 }]);
  });
});

describe("the account list", () => {
  interface AccountRow {
    email: string;
    joined_at: string;
    last_active_at: string;
    set_up: boolean;
    days_reviewing: number;
  }
  const accounts = () => call<AccountRow[]>(user, session, "admin_accounts()");
  const named = async (email: string, joined: string) => {
    const id = await createUser(null);
    await owner("update auth.users set email = $2, created_at = $3 where id = $1", [
      id,
      email,
      joined,
    ]);
    return id;
  };

  it("needs the password", async () => {
    expect((await errorFrom(accounts())).message).toBe("admin_locked");
  });

  it("shows when each account was active, and nothing they wrote", async () => {
    await unlock(user, session);
    const domain = `${randomUUID()}.test`;
    const writer = await named(`writer.name@${domain}`, "2026-01-02T12:00:00Z");
    const quiet = await named(`abc@${domain}`, "2026-01-03T12:00:00Z");
    await owner("update auth.users set last_sign_in_at = '2026-01-05T12:00:00Z' where id = $1", [
      quiet,
    ]);
    await as(writer, (q) => q("insert into public.profiles (timezone) values ('UTC')"));
    const v = await addPrecept(writer, "Secret title");
    await callSave(writer, today(), [entry(v.id, "breached", "Secret observation")]);

    const all = await accounts();
    const mine = all.filter((a) => a.email.endsWith(domain));
    // Most recently active first.
    expect(mine.map((a) => [a.email, a.set_up, a.days_reviewing])).toEqual([
      [`writer.name@${domain}`, true, 1],
      [`abc@${domain}`, false, 0],
    ]);
    expect(Date.now() - Date.parse(mine[0]?.last_active_at ?? "")).toBeLessThan(60_000);
    expect(Date.parse(mine[1]?.last_active_at ?? "")).toBe(Date.parse("2026-01-05T12:00:00Z"));
    expect(Object.keys(mine[0] ?? {}).sort()).toEqual([
      "admin",
      "days_reviewing",
      "email",
      "id",
      "joined_at",
      "last_active_at",
      "set_up",
      "superadmin",
    ]);
    expect(JSON.stringify(all)).not.toMatch(/secret|breached/i);
    await owner("delete from auth.users where id = any($1)", [[writer, quiet]]);
  });
});

describe("error reports", () => {
  it("are counted, without saying who", async () => {
    await report(user, "TypeError");
    await report(await createUser(), "TypeError");
    await report(user, "57014", "/week");
    await unlock(user, session);
    const { errors } = await overview(user, session);
    expect(errors).toHaveLength(2);
    expect(errors).toContainEqual(
      expect.objectContaining({ code: "TypeError", place: "/day", build: "abc1234", count: 2 }),
    );
    expect(JSON.stringify(errors)).not.toContain(user);
  });

  it("cannot hold free text", async () => {
    for (const [code, place, build] of [
      ["I broke a precept", "/day", "abc"],
      ["TypeError", "/day?note=private words", "abc"],
      ["TypeError", "/day", "private words"],
    ] as const)
      expect((await errorFrom(report(user, code, place, build))).code).toBe(BROKEN_CHECK);
  });

  it("stop at 200 kinds a day, and go after 30 days", async () => {
    await owner(`insert into private.app_errors (day, code, place, build)
      select (now() at time zone 'UTC')::date, 'E' || n, '/', 'abc' from generate_series(1, 200) n`);
    await report(user, "OneMore");
    expect(await owner("select 1 from private.app_errors where code = 'OneMore'")).toEqual([]);
    await owner("update private.app_errors set day = day - 31");
    await report(user, "OneMore");
    expect(await owner("select code from private.app_errors")).toEqual([{ code: "OneMore" }]);
  });
});

describe("the admin tables", () => {
  it("cannot be reached directly", async () => {
    await unlock(user, session);
    for (const table of [
      "admin_password",
      "admin_attempts",
      "admin_sessions",
      "app_errors",
      "landing_counts",
    ])
      for (const who of [user, null])
        expect(
          (await errorFrom(as(who, (q) => q(`select * from private.${table}`), session))).code,
        ).toBe(DENIED);
    for (const sql of [
      "private.set_initial_admin_password('chosen by someone else')",
      "private.check_admin_password('x')",
      "private.require_admin()",
    ])
      expect((await errorFrom(as(user, (q) => q(`select ${sql}`), session))).code).toBe(DENIED);
  });
});
