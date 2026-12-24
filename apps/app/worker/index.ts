import Anthropic from "@anthropic-ai/sdk";
import { check } from "./check";

/** The secrets are missing until they have been set. Then every request waits for an admin. */
export interface Env {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  ANTHROPIC_API_KEY?: string;
  REVIEW_KEY?: string;
}

const answer = (status: number, body: object) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The only server code. Everything else is a file. */
export async function handle(request: Request, env: Env, send: typeof fetch): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/check-request") return checkRequest(request, env, send);
  if (pathname === "/api/count-landing") return countLanding(request, env, send);
  return answer(404, {});
}

/** Programs that load pages to read or measure them. */
const PROGRAM = /bot|crawl|spider|headless|lighthouse|preview/i;

/**
 * Adds one visit to the landing page to the totals on the admin page. Passes on only what happened:
 * nothing about the visitor. The page doesn't wait for the answer.
 */
async function countLanding(request: Request, env: Env, send: typeof fetch): Promise<Response> {
  if (request.method !== "POST") return answer(405, {});
  const program = PROGRAM.test(request.headers.get("User-Agent") ?? "bot");
  // Older browsers don't say where a request comes from.
  const from = request.headers.get("Sec-Fetch-Site") ?? "same-origin";
  if (program || from !== "same-origin") return answer(403, {});
  if (!env.REVIEW_KEY) return answer(200, {});
  try {
    const text = await request.text();
    if (text.length > 300) return answer(400, {});
    const response = await send(`${env.SUPABASE_URL}/rest/v1/rpc/count_landing`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ key: env.REVIEW_KEY, events: JSON.parse(text) as unknown }),
    });
    if (!response.ok) throw new Error(`count_landing answered ${String(response.status)}`);
    return answer(200, {});
  } catch (error) {
    console.error("A visit was not counted:", error instanceof Error ? error.message : "Unknown");
    return answer(400, {});
  }
}

/**
 * Checks one new request, for the person who made it. The database decides whose request it is and
 * whether it was checked before.
 */
async function checkRequest(request: Request, env: Env, send: typeof fetch): Promise<Response> {
  if (request.method !== "POST") return answer(405, {});
  const authorization = request.headers.get("Authorization");
  if (!authorization) return answer(401, {});
  const { ANTHROPIC_API_KEY: apiKey, REVIEW_KEY: key } = env;
  if (!apiKey || !key) return answer(200, { published: false });

  const call = async (name: string, args: object): Promise<Response> => {
    const response = await send(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: authorization,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!response.ok) throw new Error(`${name} answered ${String(response.status)}`);
    return response;
  };

  try {
    const { request: id } = (await request.json()) as { request?: unknown };
    const started = await call("start_check", { request: id, key });
    const client = new Anthropic({ apiKey, fetch: send, timeout: 30_000, maxRetries: 1 });
    const verdict = await check(client, (await started.json()) as Parameters<typeof check>[1]);
    await call("finish_check", { request: id, key, ...verdict });
    return answer(200, { published: verdict.publish });
  } catch (error) {
    // Only the kind of failure. The message could repeat what someone wrote.
    console.error("A request was not checked:", error instanceof Error ? error.name : "Unknown");
    return answer(200, { published: false });
  }
}

export default {
  fetch: (request: Request, env: Env) => handle(request, env, (...args) => fetch(...args)),
};
