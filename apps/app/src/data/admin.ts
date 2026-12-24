import type { PlainDate } from "@precept-review/core";
import { AppError } from "./errors";
import type { RequestStatus } from "./meta";
import { supabase } from "./supabase";

export interface Overview {
  initial_password: boolean;
  database_bytes: number;
  accounts: number;
  set_up: number;
  reviewed_this_week: number;
  /** The last 14 days, newest first. */
  days: {
    date: PlainDate;
    new_accounts: number;
    /** Who saved a review that day. */
    people: number;
    /** Who saved one the day before. */
    people_before: number;
    /** How many of those also saved one that day. */
    retained: number;
    assessments: number;
  }[];
  /** The last 14 days, most recent first. */
  errors: { code: string; place: string; build: string; count: number; last_at: string }[];
}

/** What is counted on the landing page, each once a visit. The database knows the same names. */
export type LandingEvent =
  | "visit"
  | "choose"
  | "record"
  | "week"
  | "month"
  | "questions"
  | "end"
  /** Any of the three that lead to Google. */
  | "start"
  | "start_top"
  | "start_end"
  | "sign_in"
  | "source_top"
  | "source_end"
  | "demo";

/** One of the last 24, oldest first. The last is still going. */
export interface Hour {
  at: string;
  visits: number;
  /** Visits that pressed Start reviewing or Sign in. */
  starts: number;
  new_accounts: number;
}

/** The last 14 days, newest first. An event that didn't happen is left out. */
export type Landing = { date: PlainDate; counts: Partial<Record<LandingEvent, number>> }[];

export interface AdminAccount {
  id: string;
  admin: boolean;
  /** The one account that chooses admins. */
  superadmin: boolean;
  email: string;
  joined_at: string;
  last_active_at: string;
  set_up: boolean;
  /** Days with a review saved, out of the last 14. */
  days_reviewing: number;
}

/** The most accounts the database returns. */
export const ACCOUNT_LIMIT = 500;

/** Null when the admin password has to be entered first. */
export type FullOverview = Overview & { landing: Landing; hours: Hour[] };

export async function loadOverview(): Promise<FullOverview | null> {
  const [overview, landing, hours] = await Promise.all([
    load<Overview>("admin_overview"),
    load<Landing>("admin_landing"),
    load<Hour[]>("admin_hours"),
  ]);
  return overview && landing && hours && { ...overview, landing, hours };
}

/** The most recently active first. Null when the admin password has to be entered first. */
export const loadAdminAccounts = () => load<AdminAccount[]>("admin_accounts");

/** `seen` is where the admin saw it, so that two admins can't undo each other by accident. */
export const moveRequest = (request: string, seen: RequestStatus, next: RequestStatus) =>
  change("admin_move_request", { request, seen, next });

/** Makes a request in review public, in this wording. */
export const publishRequest = (request: string, headline: string, body: string) =>
  change("admin_publish_request", { request, headline, body });

export const removeRequest = (request: string) => change("admin_remove_request", { request });

export const removeImage = (image: string) => change("admin_remove_image", { image });

export const removeComment = (comment: string) => change("admin_remove_comment", { comment });

/** Admins open the admin pages without the password. Only the superadmin can choose them. */
export const setAdmin = (account: string, admin: boolean) =>
  change("admin_set_admin", { account, admin });

async function change(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(name, args);
  if (error?.message === "admin_locked")
    throw new AppError("This page has locked itself. Reload it and enter the password again.");
  if (error) throw error;
}

async function load<T>(name: string): Promise<T | null> {
  const loaded = await supabase.rpc(name);
  if (loaded.error?.message === "admin_locked") return null;
  if (loaded.error) throw loaded.error;
  return loaded.data as T;
}

export async function unlockAdmin(password: string): Promise<void> {
  const answer = await supabase.rpc("admin_unlock", { password });
  if (answer.error) throw answer.error;
  checkAnswer(answer.data);
}

export async function lockAdmin(): Promise<void> {
  const { error } = await supabase.rpc("admin_lock");
  if (error) throw error;
}

export async function changeAdminPassword(current: string, next: string): Promise<void> {
  const answer = await supabase.rpc("admin_change_password", {
    current_password: current,
    new_password: next,
  });
  if (answer.error?.message === "admin_locked")
    throw new AppError("This page has locked itself. Reload it and enter the password again.");
  if (answer.error) throw answer.error;
  checkAnswer(answer.data);
}

function checkAnswer(answer: unknown): void {
  if (answer === "ok") return;
  if (answer === "wrong") throw new AppError("That password isn’t right.");
  if (answer === "wait") throw new AppError("Too many attempts. Try again in 15 minutes.");
  if (answer === "not_set") throw new AppError("No admin password has been set yet.");
  throw new Error("Unexpected answer");
}
