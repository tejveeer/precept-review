import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, createUser, errorFrom, owner, pool } from "./database";

interface Item {
  id: string;
  kind: string;
  headline: string;
  body: string;
  status: string;
  comments: number;
  new_comments: number;
  mine: boolean;
  maker: string | null;
  votes: number;
  voted: boolean;
  new: boolean;
  original: string | null;
  reason: string | null;
}
interface News {
  admin: boolean;
  superadmin: boolean;
  count: number;
  notices: {
    id: string;
    kind: string;
    headline: string;
    body: string;
    about: string;
    mine: boolean;
  }[];
}

const call = async <T = null>(user: string | null, sql: string, values: unknown[] = []) =>
  (await as(user, (q) => q<{ result: T }>(`select public.${sql} as result`, values), "any"))[0]
    ?.result as T;
const submit = (user: string, body = "Bigger squares", kind = "feature") =>
  call<string>(user, "add_request($1, $2)", [kind, body]);
const KEY = "invented review key";
const startCheck = (user: string, id: string, key = KEY) =>
  call<{ kind: string; body: string }>(user, "start_check($1, $2)", [id, key]);
const finishCheck = (user: string, id: string, publish: boolean, wording: string, reason = "") =>
  call(user, "finish_check($1, $2, $3, $4, $5)", [id, KEY, publish, wording, reason]);
/** A request that has passed the check and is public. */
const add = async (user: string, body = "Bigger squares", kind = "feature") => {
  const id = await submit(user, body, kind);
  await startCheck(user, id);
  await finishCheck(user, id, true, body);
  return id;
};
const vote = (user: string, id: string, wanted = true) =>
  call(user, "vote_request($1, $2)", [id, wanted]);
const open = (user: string) => call<Item[]>(user, "open_meta()");
const news = (user: string) => call<News>(user, "meta_news(true)");
const comment = (user: string, id: string, body: string) =>
  call(user, "add_comment($1, $2)", [id, body]);
const comments = (user: string, id: string) =>
  call<{ id: string; by: string; mine: boolean; body: string }[]>(user, "request_comments($1)", [
    id,
  ]);
const move = (user: string, id: string, seen: string, next: string) =>
  call(user, "admin_move_request($1, $2, $3)", [id, seen, next]);
const complete = async (id: string) => {
  await move(admin, id, "requested", "in_progress");
  await move(admin, id, "in_progress", "completed");
};
const createSuperadmin = async () => {
  const id = await createUser();
  await owner(
    "with u as (update auth.users set email_confirmed_at = now() where id = $1 returning email) select private.set_superadmin(email) from u",
    [id],
  );
  return id;
};
const createAdmin = async () => {
  const id = await createUser();
  await owner("insert into private.admins (user_id) values ($1)", [id]);
  return id;
};

let ana: string;
let ben: string;
let admin: string;

beforeEach(async () => {
  await owner("delete from private.requests");
  await owner("delete from private.admins");
  await owner("delete from private.superadmin");
  await owner("select private.set_review_key('an earlier key'), private.set_review_key($1)", [KEY]);
  [ana, ben, admin] = [await createUser(), await createUser(), await createAdmin()];
});
afterAll(async () => {
  await owner("delete from private.requests");
  await owner("delete from private.admins");
  await owner("delete from private.superadmin");
  await pool.end();
});

describe("requests", () => {
  it("are seen by everyone, saying who made them only to admins", async () => {
    const id = await add(ana, "  Bigger squares ");
    await vote(ben, id);
    const seen = await open(ben);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      id,
      kind: "feature",
      body: "Bigger squares",
      status: "requested",
      mine: false,
      votes: 2,
      voted: true,
      new: true,
    });
    expect((await open(ana))[0]).toMatchObject({ mine: true, voted: true });
    expect(JSON.stringify(seen)).not.toContain(ana);
    expect(JSON.stringify(seen)).not.toContain("@");
    expect(seen[0]?.maker).toBeNull();
    // Only admins see who made it, and not even they see who upvoted it.
    const [user] = await owner<{ email: string }>("select email from auth.users where id = $1", [
      ana,
    ]);
    const shown = await open(admin);
    expect(shown[0]?.maker).toBe(user?.email);
    expect(JSON.stringify(shown).match(/@/g)).toHaveLength(1);
  });

  it("count each person's upvote once, and let them take it back", async () => {
    const id = await add(ana);
    await vote(ben, id);
    await vote(ben, id);
    expect((await open(ben))[0]?.votes).toBe(2);
    await vote(ben, id, false);
    await vote(ana, id, false);
    expect((await open(ben))[0]).toMatchObject({ votes: 0, voted: false });
  });

  it("come with the most wanted first, in progress on top and completed at the end", async () => {
    const [first, wanted, started, done] = [
      await add(ana, "first"),
      await add(ana, "wanted"),
      await add(ana, "started"),
      await add(ana, "done"),
    ];
    await vote(ben, wanted);
    await vote(ben, done);
    await move(admin, started, "requested", "in_progress");
    await complete(done);
    expect((await open(ben)).map((r) => r.id)).toEqual([started, wanted, first, done]);
  });

  it("have limits on length and number", async () => {
    expect((await errorFrom(submit(ana, "x".repeat(301)))).code).toBe("23514");
    expect((await errorFrom(submit(ana, "  "))).code).toBe("23502");
    for (let n = 0; n < 10; n++) await submit(ana);
    expect((await errorFrom(submit(ana))).message).toBe("too_many_requests");
    await submit(ben);
  });

  it("stay when their maker's account is deleted, without saying whose they were", async () => {
    const id = await add(ana);
    const held = await submit(ana, "Not checked yet");
    await comment(ana, id, "More about it");
    await comment(ben, id, "Me too");
    await vote(ben, id);
    const deleteAccount = (user: string) => call(user, "delete_my_account()");
    await deleteAccount(ana);
    expect(await open(ben)).toMatchObject([{ id, votes: 2, voted: true, mine: false }]);
    expect(await open(admin)).toMatchObject([
      { id: held, maker: null },
      { id, maker: null },
    ]);
    expect(await comments(ben, id)).toMatchObject([
      { by: "requestor", mine: false, body: "More about it" },
      { by: "other", mine: true, body: "Me too" },
    ]);
    const traces = await owner(
      "select 1 from private.requests where created_by = $1 union all select 1 from private.request_votes where user_id = $1 union all select 1 from private.request_comments where user_id = $1",
      [ana],
    );
    expect(traces).toEqual([]);
    // Those who upvoted it still hear about it.
    await complete(id);
    expect((await news(ben)).notices).toMatchObject([{ id, about: "completed", mine: false }]);
    await deleteAccount(ben);
    expect(await open(admin)).toMatchObject([{ id: held }, { id, votes: 2 }]);
  });
});

describe("a new request", () => {
  it("waits for an admin until it has been checked", async () => {
    const id = await submit(ana, "Bigger squares");
    expect(await open(ana)).toEqual([]);
    expect(await open(ben)).toEqual([]);
    expect((await errorFrom(vote(ben, id))).message).toBe("request_changed");
    expect(await open(admin)).toMatchObject([
      { id, status: "review", body: "Bigger squares", original: null, reason: null },
    ]);
    // Admins saw it above. Only what comes in after that counts.
    expect((await news(admin)).count).toBe(0);
    await submit(ana, "Smaller squares");
    expect((await news(admin)).count).toBe(1);
    expect((await news(ben)).count).toBe(0);
  });

  it("is news to everyone once it is public", async () => {
    const id = await add(ana);
    for (const user of [ana, ben, admin])
      expect(await news(user)).toMatchObject({ count: 1, notices: [] });
    expect((await open(ben))[0]).toMatchObject({ id, new: true });
    expect((await news(ben)).count).toBe(0);
    expect((await open(ben))[0]?.new).toBe(false);
    expect((await news(await createUser())).count).toBe(0);
  });

  it("gets a headline from the check, from an admin, or from its own words", async () => {
    const headline = async (id: string) =>
      (await open(admin)).find((r) => r.id === id)?.headline ?? "";
    const id = await submit(ana, "Bigger squares.");
    expect(await headline(id)).toBe("Bigger squares");
    await startCheck(ana, id);
    await call(ana, "finish_check($1, $2, true, $3, '', $4)", [id, KEY, "Bigger squares.", "Size"]);
    expect(await headline(id)).toBe("Size");

    const long = await submit(
      ana,
      "Make the squares in Week much bigger so that they are easy to press",
    );
    expect(await headline(long)).toBe("Make the squares in Week much bigger so that they are…");
    await call(admin, "admin_publish_request($1, $2, $3)", [
      long,
      "Bigger squares.",
      " Easy squares ",
    ]);
    expect(await headline(long)).toBe("Easy squares");
  });

  it("goes public in its new wording when it passes, without the old one", async () => {
    const id = await submit(ana, "make the damn squares biger");
    expect(await startCheck(ana, id)).toEqual({
      kind: "feature",
      body: "make the damn squares biger",
      images: [],
    });
    await finishCheck(ana, id, true, "Make the squares bigger.");
    expect(await open(ben)).toMatchObject([
      { id, status: "requested", body: "Make the squares bigger.", votes: 1 },
    ]);
    expect(JSON.stringify(await open(admin))).not.toContain("damn");
  });

  it("goes to admins with the reason and both wordings when it is held back", async () => {
    const id = await submit(ana, "buy my stuff");
    await startCheck(ana, id);
    await finishCheck(ana, id, false, "An advertisement.", "Not about the app");
    expect(await open(ana)).toEqual([]);
    expect((await open(admin))[0]).toMatchObject({
      body: "An advertisement.",
      original: "buy my stuff",
      reason: "Not about the app",
    });

    const publish = (user: string) =>
      call(user, "admin_publish_request($1, $2)", [id, "Say who runs the app."]);
    expect((await errorFrom(publish(ana))).message).toBe("admin_locked");
    await publish(admin);
    expect((await open(ben))[0]).toMatchObject({
      status: "requested",
      body: "Say who runs the app.",
      original: null,
      reason: null,
    });
    expect((await errorFrom(publish(admin))).message).toBe("request_changed");
  });

  it("can't be let through by its maker, checked twice, or checked by someone else", async () => {
    const id = await submit(ana);
    expect((await errorFrom(startCheck(ana, id, "a guess"))).message).toBe("wrong_key");
    expect((await errorFrom(startCheck(ana, id, "an earlier key"))).message).toBe("wrong_key");
    expect((await errorFrom(startCheck(ben, id))).message).toBe("request_changed");
    // Not before the check has begun.
    expect((await errorFrom(finishCheck(ana, id, true, "x"))).message).toBe("request_changed");
    await startCheck(ana, id);
    expect((await errorFrom(startCheck(ana, id))).message).toBe("request_changed");
    expect((await errorFrom(move(admin, id, "review", "requested"))).message).toBe(
      "invalid_request",
    );
    await finishCheck(ana, id, true, "x");
    expect((await errorFrom(finishCheck(ana, id, true, "y"))).message).toBe("request_changed");
  });
});

describe("starting work on a request", () => {
  it("tells only those who upvoted it", async () => {
    const id = await add(ana);
    const other = await createUser();
    await vote(ben, id);
    for (const user of [ana, ben, other]) await open(user);
    await move(admin, id, "requested", "in_progress");
    expect((await news(ana)).notices).toMatchObject([{ id, about: "started", mine: true }]);
    expect((await news(ben)).notices).toMatchObject([{ id, about: "started", mine: false }]);
    expect(await news(other)).toMatchObject({ count: 0, notices: [] });
    // An app from before this can't tell a start from a completion.
    expect((await call<News>(ben, "meta_news()")).notices).toEqual([]);

    await move(admin, id, "in_progress", "requested");
    expect((await news(ben)).notices).toEqual([]);
    await vote(ana, id, false);
    await move(admin, id, "requested", "in_progress");
    expect((await news(ana)).notices).toEqual([]);
    await move(admin, id, "in_progress", "completed");
    expect((await news(ben)).notices).toMatchObject([{ id, about: "completed" }]);
    await move(admin, id, "completed", "in_progress");
    expect((await news(ben)).notices).toEqual([]);
  });
});

describe("comments", () => {
  it("say what part their writer has, and nothing else about them", async () => {
    const boss = await createSuperadmin();
    const id = await add(ana);
    await comment(ana, id, " When I'm on my phone ");
    await comment(boss, id, "Thank you");
    await comment(ben, id, "Me too");
    await comment(admin, id, "And me");
    const seen = await comments(ben, id);
    expect(seen.map((c) => [c.by, c.mine, c.body])).toEqual([
      ["requestor", false, "When I'm on my phone"],
      ["developer", false, "Thank you"],
      ["other", true, "Me too"],
      ["other", false, "And me"],
    ]);
    for (const user of [ana, ben, boss, admin]) expect(JSON.stringify(seen)).not.toContain(user);
    expect((await open(ben))[0]?.comments).toBe(4);
  });

  it("tell the person who made the request when the developer writes one", async () => {
    const boss = await createSuperadmin();
    const id = await add(ana);
    await vote(ben, id);
    await comment(ben, id, "Me too");
    await comment(admin, id, "And me");
    expect((await news(ana)).notices).toEqual([]);
    await comment(boss, id, "On which phone?");
    expect((await news(ana)).notices).toMatchObject([{ id, about: "comment", mine: true }]);
    expect((await news(ben)).notices).toEqual([]);
    await call(ana, "close_notices($1)", [[id]]);
    expect((await news(ana)).notices).toEqual([]);
    await comment(boss, id, "Never mind");
    await comment(boss, id, "Found it");
    expect((await news(ana)).notices).toHaveLength(1);

    const own = await add(boss);
    await comment(boss, own, "A note");
    expect((await news(boss)).notices).toEqual([]);
  });

  it("add to everyone else's number, and mark the request until its page is opened", async () => {
    const id = await add(ana);
    const quiet = await add(ana, "Another");
    for (const user of [ana, ben, admin]) await open(user);
    await comment(ben, id, "Me too");
    await comment(ben, id, "On my phone");
    expect((await news(ana)).count).toBe(2);
    expect((await news(admin)).count).toBe(2);
    // Not one's own.
    expect((await news(ben)).count).toBe(0);
    const unread = async (user: string, request = id) =>
      (await open(user)).find((r) => r.id === request)?.new_comments;
    expect(await unread(ben)).toBe(0);

    // Opening Meta clears the number, and the request stays marked.
    expect(await unread(ana)).toBe(2);
    expect((await news(ana)).count).toBe(0);
    expect(await unread(ana)).toBe(2);
    expect(await unread(ana, quiet)).toBe(0);
    await comments(ana, id);
    expect(await unread(ana)).toBe(0);
    // Each person's own.
    expect(await unread(admin)).toBe(2);

    await comment(ben, id, "Still");
    expect(await news(ana)).toMatchObject({ count: 1 });
    // Going straight to its page is enough.
    await comments(ana, id);
    expect((await news(ana)).count).toBe(0);
    // Nor what was there before someone joined.
    expect(await unread(await createUser())).toBe(0);
  });

  it("are only on public requests, within limits, and removed only by admins", async () => {
    const hidden = await submit(ana);
    expect((await errorFrom(comment(ana, hidden, "x"))).message).toBe("request_changed");
    expect(await comments(ana, hidden)).toEqual([]);
    const id = await add(ana);
    expect((await errorFrom(comment(ben, id, " "))).code).toBe("23502");
    expect((await errorFrom(comment(ben, id, "x".repeat(501)))).code).toBe("23514");
    for (let n = 0; n < 30; n++) await comment(ben, id, "x");
    expect((await errorFrom(comment(ben, id, "x"))).message).toBe("too_many_comments");
    const first = (await comments(ben, id))[0]?.id;
    const remove = (user: string) => call(user, "admin_remove_comment($1)", [first]);
    expect((await errorFrom(remove(ben))).message).toBe("admin_locked");
    await remove(admin);
    expect(await comments(ben, id)).toHaveLength(29);
    await call(ben, "delete_my_account()");
    expect(await comments(ana, id)).toHaveLength(29);
  });
});

describe("images", () => {
  // The start of a JPEG file, then anything.
  const jpeg = (size = 10) =>
    Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(size - 3, 7)]).toString("base64");
  const submitWith = (user: string, images: string[]) =>
    call<string>(user, "add_request('bug', 'It looks wrong', $1)", [images]);
  const commentWith = (user: string, id: string, images: string[]) =>
    call(user, "add_comment($1, 'Like this', $2)", [id, images]);
  const image = (user: string, id?: string) => call<string | null>(user, "meta_image($1)", [id]);
  const imagesOf = async (user: string, id: string) =>
    (await call<{ id: string; images: string[] }[]>(user, "open_meta()")).find((r) => r.id === id)
      ?.images ?? [];

  it("come with a request, in order, to the check, admins and then everyone", async () => {
    const files = [jpeg(100), jpeg(10), jpeg(50)];
    const id = await submitWith(ana, files);
    const held = await imagesOf(admin, id);
    expect(await Promise.all(held.map((i) => image(admin, i)))).toEqual(files);
    // Not even its maker gets it before it is public, as with the request itself.
    expect(await image(ben, held[0])).toBeNull();
    expect(await startCheck(ana, id)).toMatchObject({ images: files });
    await finishCheck(ana, id, true, "It looks wrong.");
    expect(await imagesOf(ben, id)).toEqual(held);
    expect(await image(ben, held[0])).toBe(files[0]);
  });

  it("come with a comment, and go with it", async () => {
    const id = await add(ana);
    await commentWith(ben, id, [jpeg(), jpeg()]);
    const [seen] = await call<{ id: string; images: string[] }[]>(ana, "request_comments($1)", [
      id,
    ]);
    expect(seen?.images).toHaveLength(2);
    expect(await imagesOf(ana, id)).toEqual([]);
    expect(await image(ana, seen?.images[0])).toBe(jpeg());
    await call(admin, "admin_remove_comment($1)", [seen?.id]);
    expect(await image(ana, seen?.images[0])).toBeNull();
  });

  it("have limits on number, size and kind", async () => {
    expect((await errorFrom(submitWith(ana, Array<string>(4).fill(jpeg())))).message).toBe(
      "invalid_request",
    );
    expect((await errorFrom(submitWith(ana, [jpeg(400 * 1024 + 1)]))).code).toBe("23514");
    const page = Buffer.from("<script>").toString("base64");
    expect((await errorFrom(submitWith(ana, [page]))).code).toBe("23514");
    // Nothing is kept of a request whose images were refused.
    expect(await open(admin)).toEqual([]);
    const id = await add(ana);
    for (let n = 0; n < 5; n++) await commentWith(ben, id, [jpeg(), jpeg(), jpeg()]);
    expect((await errorFrom(commentWith(ben, id, [jpeg()]))).message).toBe("too_many_images");
    await commentWith(ben, id, []);
  });

  it("can be removed on their own, only by admins", async () => {
    const id = await submitWith(ana, [jpeg(), jpeg(20)]);
    const [first, second] = await imagesOf(admin, id);
    const remove = (user: string) => call(user, "admin_remove_image($1)", [first]);
    expect((await errorFrom(remove(ana))).message).toBe("admin_locked");
    await remove(admin);
    expect(await imagesOf(admin, id)).toEqual([second]);
  });
});

describe("a completed request", () => {
  it("tells its maker and everyone who upvoted, and shows everyone else a number", async () => {
    const other = await createUser();
    const id = await add(ana, "Week loses its place", "bug");
    await vote(ben, id);
    for (const user of [ana, ben, other]) await open(user);
    await complete(id);

    const notice = {
      id,
      kind: "bug",
      headline: "Week loses its place",
      body: "Week loses its place",
      about: "completed",
    };
    expect(await news(ana)).toEqual({
      admin: false,
      superadmin: false,
      count: 0,
      notices: [{ ...notice, mine: true }],
    });
    expect((await news(ben)).notices).toEqual([{ ...notice, mine: false }]);
    expect(await news(other)).toMatchObject({ admin: false, count: 1, notices: [] });

    await call(ben, "close_notices($1)", [[id]]);
    expect(await news(ben)).toMatchObject({ count: 0, notices: [] });
    // Closing one person's notice leaves the other's.
    expect((await news(ana)).notices).toHaveLength(1);
  });

  it("only adds to the number when an admin made it", async () => {
    const id = await add(admin);
    await vote(ben, id);
    await open(ben);
    await complete(id);
    expect(await news(ben)).toMatchObject({ count: 1, notices: [] });
    await complete(await add(admin));
    expect((await news(ben)).count).toBe(2);
  });

  it("counts as an admin's when a migration added it", async () => {
    const [row] = await owner<{ id: string }>(
      "insert into private.requests (kind, headline, body, status, published_at) values ('feature', 'MCP', 'MCP', 'in_progress', now()) returning id",
    );
    const id = row?.id ?? "";
    await vote(ana, id);
    expect(await open(ana)).toMatchObject([{ id, mine: false, voted: true, votes: 1 }]);
    await move(admin, id, "in_progress", "completed");
    expect(await news(ana)).toMatchObject({ count: 1, notices: [] });
    expect((await errorFrom(move(admin, id, "in_progress", "completed"))).message).toBe(
      "request_changed",
    );
  });

  it("clears the number when Meta is opened, marked as new that once", async () => {
    await complete(await add(admin));
    expect((await open(ben))[0]?.new).toBe(true);
    expect((await news(ben)).count).toBe(0);
    expect((await open(ben))[0]?.new).toBe(false);
  });

  it("is not news to someone who joined later", async () => {
    await complete(await add(admin));
    expect((await news(await createUser())).count).toBe(0);
  });

  it("can no longer be upvoted, and moving it back takes the notices back", async () => {
    const id = await add(ana);
    await complete(id);
    expect((await errorFrom(vote(ben, id))).message).toBe("request_changed");
    await move(admin, id, "completed", "in_progress");
    await open(ana);
    await open(ben);
    expect(await news(ana)).toMatchObject({ count: 0, notices: [] });
    expect(await news(ben)).toMatchObject({ count: 0, notices: [] });
  });
});

describe("admin accounts", () => {
  const setAdmin = (user: string, account: string, value: boolean) =>
    call(user, "admin_set_admin($1, $2)", [account, value]);

  it("open the admin page without the password", async () => {
    expect((await news(admin)).admin).toBe(true);
    await call(admin, "admin_overview()");
    expect((await errorFrom(call(ana, "admin_overview()"))).message).toBe("admin_locked");
  });

  it("are chosen only by the superadmin", async () => {
    const boss = await createUser();
    await owner(
      "update auth.users set email = 'Boss@example.test', email_confirmed_at = now() where id = $1",
      [boss],
    );
    await owner("select private.set_superadmin(' boss@Example.test ')");
    expect(await news(boss)).toMatchObject({ admin: true, superadmin: true });
    expect(await news(admin)).toMatchObject({ admin: true, superadmin: false });

    await setAdmin(boss, ana, true);
    await setAdmin(boss, ana, true);
    const listed = await call<{ id: string; admin: boolean; superadmin: boolean }[]>(
      ana,
      "admin_accounts()",
    );
    const of = (id: string) => listed.find((a) => a.id === id);
    expect(of(boss)).toMatchObject({ admin: true, superadmin: true });
    expect(of(ana)).toMatchObject({ admin: true, superadmin: false });
    expect(of(ben)).toMatchObject({ admin: false, superadmin: false });

    for (const [who, account, value] of [
      [ana, ben, true],
      [ana, boss, false],
      [ben, ben, true],
    ] as const)
      expect((await errorFrom(setAdmin(who, account, value))).message).toBe("not_superadmin");
    await setAdmin(boss, ana, false);
    expect((await errorFrom(call(ana, "admin_accounts()"))).message).toBe("admin_locked");
    // Nothing takes this from the superadmin, not even a slip of their own.
    await setAdmin(boss, boss, false);
    expect((await news(boss)).superadmin).toBe(true);
  });

  it("have no superadmin until its address is set and confirmed", async () => {
    await owner("update auth.users set email = 'boss@example.test' where id = $1", [ana]);
    await owner("update auth.users set email_confirmed_at = null where id = $1", [ana]);
    expect((await errorFrom(setAdmin(ana, ana, true))).message).toBe("not_superadmin");
    await owner("select private.set_superadmin('boss@example.test')");
    expect(await news(ana)).toMatchObject({ admin: false, superadmin: false });
    expect((await errorFrom(setAdmin(ana, ana, true))).message).toBe("not_superadmin");
  });

  it("are the only ones who can manage requests", async () => {
    const id = await add(ana);
    for (const work of [
      () => move(ana, id, "requested", "in_progress"),
      () => call(ana, "admin_remove_request($1)", [id]),
    ])
      expect((await errorFrom(work())).message).toBe("admin_locked");
    await call(admin, "admin_remove_request($1)", [id]);
    expect(await open(ana)).toEqual([]);
  });

  it("move a request one step at a time, and only from where they saw it", async () => {
    const id = await add(ana);
    expect((await errorFrom(move(admin, id, "requested", "completed"))).message).toBe(
      "invalid_request",
    );
    await move(admin, id, "requested", "in_progress");
    expect((await errorFrom(move(admin, id, "requested", "in_progress"))).message).toBe(
      "request_changed",
    );
    expect((await errorFrom(move(admin, randomUUID(), "requested", "in_progress"))).message).toBe(
      "request_changed",
    );
  });
});

describe("the Meta tables", () => {
  it("cannot be reached directly, or by anyone signed out", async () => {
    for (const table of [
      "admins",
      "superadmin",
      "requests",
      "request_votes",
      "request_notices",
      "request_comments",
      "request_images",
      "meta_opened",
      "review_key",
    ])
      for (const who of [admin, null])
        expect((await errorFrom(as(who, (q) => q(`select * from private.${table}`)))).code).toBe(
          "42501",
        );
    for (const sql of [
      "meta_news()",
      "open_meta()",
      "add_request('bug', 'x')",
      "admin_accounts()",
      "request_comments(gen_random_uuid())",
      "add_comment(gen_random_uuid(), 'x')",
    ])
      expect((await errorFrom(call(null, sql))).code).toBe("42501");
    for (const sql of [`private.is_admin('${ana}')`, `private.request_list('${ana}')`])
      expect((await errorFrom(as(ana, (q) => q(`select ${sql}`)))).code).toBe("42501");
  });
});
