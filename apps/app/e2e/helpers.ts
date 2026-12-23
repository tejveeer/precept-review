import AxeBuilder from "@axe-core/playwright";
import { todayIn } from "@precept-review/core";
import { expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

const url = process.env["EXPO_PUBLIC_SUPABASE_URL"] ?? "";
const key = process.env["EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] ?? "";

// These tests create users, so they must never reach a real project.
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("Browser tests only run against a local Supabase.");

export interface Session {
  access_token: string;
  user: { id: string; email: string };
}

/** Makes a real local user. Passwords exist only in the local setup, for this purpose. */
export const createUser = () =>
  authenticate("signup", { email: `${randomUUID()}@example.test`, password: randomUUID() });

// The address is set by supabase/superadmin.sql before the tests run.
const SUPERADMIN = { email: "superadmin@example.test", password: "browser-tests-only" };
export const signInSuperadmin = () => authenticate("token?grant_type=password", SUPERADMIN);
/** Everyone shares this account, so e2e/setup.ts makes it once. */
export async function createSuperadmin() {
  const existing = await signInSuperadmin().catch(() => null);
  if (!existing) await settle(await authenticate("signup", SUPERADMIN), ["Quiet hour"]);
}

async function authenticate(
  path: string,
  credentials: { email: string; password: string },
): Promise<Session> {
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  if (!response.ok) throw new Error(`Signing in failed: ${await response.text()}`);
  return (await response.json()) as Session;
}

export async function api(session: Session, path: string, body: unknown): Promise<unknown> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} failed: ${text}`);
  return text ? JSON.parse(text) : null;
}

/** A user who has finished the first run, with precepts that started on a given date. */
export async function createSettledUser(
  titles: string | string[],
  from = "2026-01-01",
): Promise<Session> {
  const session = await createUser();
  await settle(session, [titles].flat(), from);
  return session;
}

async function settle(session: Session, titles: string[], from = "2026-01-01") {
  await api(session, "profiles", { timezone: TIME_ZONE });
  await api(session, "rpc/change_precepts", {
    operations: titles.map((title) => ({
      type: "create",
      title,
      boundary: null,
      effective_from: from,
    })),
  });
}

export const TIME_ZONE = "America/Toronto";
export const today = () => todayIn(TIME_ZONE);

/** Reviews every precept as Stable on the given days. */
export async function review(session: Session, days: string[]) {
  const versions = (await get(session, "precept_versions?select=id")) as { id: string }[];
  for (const day of days)
    await api(session, "rpc/save_day", {
      day,
      entries: versions.map(({ id }) => ({ version_id: id, status: "stable" })),
    });
}

export async function get(session: Session, path: string): Promise<unknown> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}` },
  });
  if (!response.ok) throw new Error(`${path} failed: ${await response.text()}`);
  return response.json();
}

/** Stands in for Google: approves at once and signs in as the given user. */
export async function useGoogle(page: Page, session: Session) {
  await page.route("**/auth/v1/authorize?*", async (route) => {
    const asked = new URL(route.request().url()).searchParams;
    expect(asked.get("provider")).toBe("google");
    expect(asked.get("code_challenge_method")).toBe("s256");
    expect(asked.get("code_challenge")).toBeTruthy();
    const back = asked.get("redirect_to") ?? "";
    expect(back).toBe("http://localhost:8081/auth/callback");
    await route.fulfill({
      status: 302,
      headers: { location: `${back}?code=${randomUUID()}` },
    });
  });
  await page.route("**/auth/v1/token?grant_type=pkce", async (route) => {
    const sent = route.request().postDataJSON() as { code_verifier?: string };
    expect(sent.code_verifier).toBeTruthy();
    await route.fulfill({ json: session, headers: { "access-control-allow-origin": "*" } });
  });
}

export async function signIn(page: Page, session: Session) {
  await useGoogle(page, session);
  await page.goto("/");
  await page.getByRole("link", { name: "Start reviewing" }).first().click();
}

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ")}`)).toEqual([]);
}
