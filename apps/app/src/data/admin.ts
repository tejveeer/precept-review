import type { PlainDate } from "@precept-review/core";
import { AppError } from "./errors";
import { supabase } from "./supabase";

export interface Overview {
  initial_password: boolean;
  database_bytes: number;
  accounts: number;
  set_up: number;
  reviewed_this_week: number;
  /** The last 14 days, newest first. */
  days: { date: PlainDate; new_accounts: number; people: number; assessments: number }[];
  /** The last 14 days, most recent first. */
  errors: { code: string; place: string; build: string; count: number; last_at: string }[];
}

/** The most recently active first, at most 100. */
export interface AdminAccount {
  /** Shortened, such as "ana…@example.org". */
  email: string;
  joined_at: string;
  last_active_at: string;
  set_up: boolean;
  /** Days with a review saved, out of the last 14. */
  days_reviewing: number;
}

/** Null when the admin password has to be entered first. */
export async function loadAdmin(): Promise<{
  overview: Overview;
  accounts: AdminAccount[];
} | null> {
  const [overview, accounts] = await Promise.all([
    supabase.rpc("admin_overview"),
    supabase.rpc("admin_accounts"),
  ]);
  const error = overview.error ?? accounts.error;
  if (error?.message === "admin_locked") return null;
  if (error) throw error;
  return { overview: overview.data as Overview, accounts: accounts.data as AdminAccount[] };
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
