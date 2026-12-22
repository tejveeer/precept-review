import { randomUUID } from "node:crypto";
import pg from "pg";

export const DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

// These tests create and delete users, so they must never reach a real project.
if (!["127.0.0.1", "localhost"].includes(new URL(DATABASE_URL).hostname))
  throw new Error("Database tests only run against a local database.");

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export const pool = new pg.Pool({ connectionString: DATABASE_URL });

type Row = Record<string, unknown>;
export type Query = <T extends Row = Row>(sql: string, values?: unknown[]) => Promise<T[]>;

const queryOn =
  (client: pg.PoolClient | pg.Pool): Query =>
  async <T extends Row>(sql: string, values: unknown[] = []) =>
    (await client.query<T>(sql, values)).rows;

/** Runs as the database owner, which skips the privacy rules. For setup and checks only. */
export const owner = queryOn(pool);

/** Runs a transaction the way the API does for a signed-in user, or signed out when null. */
export async function as<T>(
  userId: string | null,
  work: (query: Query) => Promise<T>,
  sessionId?: string,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const role = userId ? "authenticated" : "anon";
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role, session_id: sessionId } : { role }),
    ]);
    await client.query(`set local role ${role}`);
    const result = await work(queryOn(client));
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function createUser(timezone: string | null = "America/Toronto"): Promise<string> {
  const id = randomUUID();
  await owner("insert into auth.users (id, email, created_at) values ($1, $2, now())", [
    id,
    `${id}@example.test`,
  ]);
  if (timezone)
    await as(id, (q) => q("insert into public.profiles (timezone) values ($1)", [timezone]));
  return id;
}

/** The error a piece of work fails with. Fails the test if it succeeds. */
export async function errorFrom(
  work: Promise<unknown>,
): Promise<{ message: string; code: string; detail: unknown }> {
  let result: unknown;
  try {
    result = await work;
  } catch (error) {
    if (!(error instanceof pg.DatabaseError)) throw error;
    let detail: unknown = error.detail;
    try {
      detail = JSON.parse(error.detail ?? "");
    } catch {
      // Postgres's own errors have plain text here.
    }
    return { message: error.message, code: error.code ?? "", detail };
  }
  throw new Error(`Expected an error, got ${JSON.stringify(result)}`);
}
