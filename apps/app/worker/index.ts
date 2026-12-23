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

/**
 * The only server code: checks one new request, for the person who made it. Everything else is a
 * file. The database decides whose request it is and whether it was checked before.
 */
export async function handle(request: Request, env: Env, send: typeof fetch): Promise<Response> {
  if (new URL(request.url).pathname !== "/api/check-request") return answer(404, {});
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
    const client = new Anthropic({ apiKey, fetch: send, timeout: 20_000, maxRetries: 1 });
    const verdict = await check(client, (await started.json()) as { kind: string; body: string });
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
