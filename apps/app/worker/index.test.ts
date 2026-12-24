import { describe, expect, it } from "vitest";
import { handle, type Env } from "./index";

const ENV: Env = {
  SUPABASE_URL: "https://database.test",
  SUPABASE_PUBLISHABLE_KEY: "public",
  ANTHROPIC_API_KEY: "invented",
  REVIEW_KEY: "invented review key",
};
const IMAGE = "/9j/invented";
const WRITTEN = "make the damn squares biger";
const VERDICT = {
  publish: true,
  headline: "Bigger squares",
  wording: "Make the squares bigger.",
  reason: "",
};

/** Stands in for the database and Claude, and keeps what they were sent. */
function outside(verdict: unknown, { stop = "end_turn", database = 200 } = {}) {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const send: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    sent.push({
      url: request.url,
      headers: request.headers,
      body: (await request.json()) as Record<string, unknown>,
    });
    if (request.url.startsWith("https://api.anthropic.com/"))
      return Response.json({
        type: "message",
        role: "assistant",
        stop_reason: stop,
        content: [
          { type: "thinking", thinking: "", signature: "" },
          { type: "text", text: typeof verdict === "string" ? verdict : JSON.stringify(verdict) },
        ],
      });
    if (request.url.endsWith("/start_check"))
      return Response.json(
        { kind: "feature", body: WRITTEN, images: [IMAGE] },
        { status: database },
      );
    return new Response(null, { status: 204 });
  };
  return { sent, send };
}

const ask = async (send: typeof fetch, env = ENV, init: RequestInit = {}) => {
  const response = await handle(
    new Request("https://app.test/api/check-request", {
      method: "POST",
      headers: { Authorization: "Bearer ana-token" },
      body: JSON.stringify({ request: "r1" }),
      ...init,
    }),
    env,
    send,
  );
  return { status: response.status, body: (await response.json()) as unknown };
};

describe("counting a visit to the landing page", () => {
  const BROWSER = {
    "User-Agent": "Mozilla/5.0 (iPhone) Safari/604.1",
    "Sec-Fetch-Site": "same-origin",
    Cookie: "private",
    "CF-Connecting-IP": "192.0.2.1",
  };
  const visit = (send: typeof fetch, init: RequestInit = {}, env = ENV) =>
    handle(
      new Request("https://app.test/api/count-landing", {
        method: "POST",
        headers: BROWSER,
        body: JSON.stringify(["visit", "start"]),
        ...init,
      }),
      env,
      send,
    );

  it("passes on what happened, and nothing about the visitor", async () => {
    const { sent, send } = outside(VERDICT);
    expect((await visit(send)).status).toBe(200);
    expect(sent.map((s) => s.url)).toEqual(["https://database.test/rest/v1/rpc/count_landing"]);
    expect(sent[0]?.body).toEqual({ key: ENV.REVIEW_KEY, events: ["visit", "start"] });
    expect([...(sent[0]?.headers.keys() ?? [])]).toEqual(["apikey", "content-type"]);
  });

  it("leaves out programs, other sites, and anything too long or not JSON", async () => {
    const { sent, send } = outside(VERDICT);
    const status = async (init: RequestInit) => (await visit(send, init)).status;
    expect(await status({ headers: { ...BROWSER, "User-Agent": "Googlebot/2.1" } })).toBe(403);
    expect(await status({ headers: { ...BROWSER, "Sec-Fetch-Site": "cross-site" } })).toBe(403);
    expect(await status({ headers: {} })).toBe(403);
    expect(await status({ method: "GET", body: null })).toBe(405);
    expect(await status({ body: JSON.stringify(["x".repeat(400)]) })).toBe(400);
    expect(await status({ body: "not JSON" })).toBe(400);
    expect(sent).toEqual([]);
  });

  it("counts nothing while the key is missing", async () => {
    const env = { ...ENV };
    delete env.REVIEW_KEY;
    const { sent, send } = outside(VERDICT);
    expect((await visit(send, {}, env)).status).toBe(200);
    expect(sent).toEqual([]);
  });
});

describe("checking a request", () => {
  it("publishes the new wording, as the person who asked", async () => {
    const { sent, send } = outside(VERDICT);
    expect(await ask(send)).toEqual({ status: 200, body: { published: true } });
    expect(sent.map((s) => s.url)).toEqual([
      "https://database.test/rest/v1/rpc/start_check",
      "https://api.anthropic.com/v1/messages",
      "https://database.test/rest/v1/rpc/finish_check",
    ]);
    expect(sent[2]?.headers.get("Authorization")).toBe("Bearer ana-token");
    expect(sent[2]?.body).toEqual({ request: "r1", key: ENV.REVIEW_KEY, ...VERDICT });
  });

  it("sends Claude the text, kind and images, and nothing about the person", async () => {
    const { sent, send } = outside(VERDICT);
    await ask(send);
    expect(sent[1]?.body["messages"]).toEqual([
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: IMAGE } },
          { type: "text", text: `Kind: feature\n<request>\n${WRITTEN}\n</request>` },
        ],
      },
    ]);
    expect(JSON.stringify([sent[1]?.body, [...(sent[1]?.headers ?? [])]])).not.toContain(
      "ana-token",
    );
  });

  it("holds a request back with a reason", async () => {
    const verdict = {
      ...VERDICT,
      publish: false,
      wording: "An advertisement.",
      reason: "Not about the app",
    };
    const { sent, send } = outside(verdict);
    expect(await ask(send)).toEqual({ status: 200, body: { published: false } });
    expect(sent[2]?.body).toMatchObject(verdict);
  });

  it.each([
    ["a refusal", VERDICT, { stop: "refusal" }],
    ["no JSON", "Sure!", {}],
    ["a missing field", { ...VERDICT, reason: undefined }, {}],
    ["no headline", { ...VERDICT, headline: " " }, {}],
    ["a headline that is too long", { ...VERDICT, headline: "x".repeat(61) }, {}],
    ["no wording", { ...VERDICT, wording: " " }, {}],
    ["wording that is too long", { ...VERDICT, wording: "x".repeat(301) }, {}],
  ])("leaves it for an admin after %s", async (_, verdict, options) => {
    const { sent, send } = outside(verdict, options);
    expect(await ask(send)).toEqual({ status: 200, body: { published: false } });
    expect(sent.some((s) => s.url.endsWith("/finish_check"))).toBe(false);
  });

  it("never asks Claude about a request the database won't hand over", async () => {
    const { sent, send } = outside(VERDICT, { database: 400 });
    expect(await ask(send)).toEqual({ status: 200, body: { published: false } });
    expect(sent).toHaveLength(1);
  });

  it("leaves it for an admin while a secret is missing", async () => {
    const env = { ...ENV };
    delete env.ANTHROPIC_API_KEY;
    const { sent, send } = outside(VERDICT);
    expect(await ask(send, env)).toEqual({
      status: 200,
      body: { published: false },
    });
    expect(sent).toEqual([]);
  });

  it("answers only signed-in requests to its own address", async () => {
    const { sent, send } = outside(VERDICT);
    expect((await ask(send, ENV, { headers: {} })).status).toBe(401);
    expect((await ask(send, ENV, { method: "GET", body: null })).status).toBe(405);
    const other = await handle(new Request("https://app.test/api/other"), ENV, send);
    expect(other.status).toBe(404);
    expect(sent).toEqual([]);
  });
});
