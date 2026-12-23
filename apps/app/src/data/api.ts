import {
  changePreceptsOperations,
  exportHistory,
  type saveDayEntries,
  type Assessment,
  type PlainDate,
  type PreceptOperation,
  type PreceptVersion,
} from "@precept-review/core";
import { supabase } from "./supabase";

export interface Account {
  /** Null until the first run is finished. */
  timeZone: string | null;
  versions: PreceptVersion[];
}

interface VersionRow {
  id: string;
  precept_id: string;
  title: string;
  boundary: string | null;
  effective_from: string | null;
  retired_on: string | null;
  precepts: { position: number };
}

export async function loadAccount(): Promise<Account> {
  const [profile, versions] = await Promise.all([
    supabase.from("profiles").select("timezone").maybeSingle<{ timezone: string }>(),
    loadVersions(),
  ]);
  if (profile.error) throw profile.error;
  return { timeZone: profile.data?.timezone ?? null, versions };
}

/** The API returns at most this many rows at a time. */
const PAGE = 1000;

async function loadVersions(): Promise<PreceptVersion[]> {
  const rows: VersionRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("precept_versions")
      .select(
        "id, precept_id, title, boundary, effective_from, retired_on, precepts!inner(position)",
      )
      .order("id")
      .range(rows.length, rows.length + PAGE - 1)
      .overrideTypes<VersionRow[], { merge: false }>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows.map((row) => ({
    id: row.id,
    preceptId: row.precept_id,
    position: row.precepts.position,
    title: row.title,
    boundary: row.boundary,
    effectiveFrom: row.effective_from,
    retiredOn: row.retired_on,
  }));
}

export async function saveTimeZone(userId: string, timezone: string): Promise<void> {
  const { error } = await supabase.from("profiles").upsert({ user_id: userId, timezone });
  if (error) throw error;
}

export async function changePrecepts(
  operations: readonly PreceptOperation[],
  versions: readonly PreceptVersion[],
): Promise<void> {
  const { error } = await supabase.rpc("change_precepts", {
    operations: changePreceptsOperations(operations, versions),
  });
  if (error) throw error;
}

export async function reorderPrecepts(preceptIds: readonly string[]): Promise<void> {
  const { error } = await supabase.rpc("reorder_precepts", { precept_ids: preceptIds });
  if (error) throw error;
}

interface AssessmentRow {
  version_id: string;
  date: string;
  status: Assessment["status"];
  observation: string | null;
}

const toAssessment = ({ version_id, ...rest }: AssessmentRow): Assessment => ({
  versionId: version_id,
  ...rest,
});

/** Every assessment on or after a date. */
export const loadAssessmentsFrom = (date: PlainDate) => loadAssessments(date, "9999-12-31");

/** Every assessment from one date to another, both included. */
export async function loadAssessments(from: PlainDate, to: PlainDate): Promise<Assessment[]> {
  const rows: AssessmentRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("assessments")
      .select("version_id, date, status, observation")
      .gte("date", from)
      .lte("date", to)
      .order("id")
      .range(rows.length, rows.length + PAGE - 1)
      .overrideTypes<AssessmentRow[], { merge: false }>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows.map(toAssessment);
}

/** Saves one day's review, all of it or none of it, and returns that day's assessments. */
export async function saveDay(
  day: PlainDate,
  entries: ReturnType<typeof saveDayEntries>,
): Promise<Assessment[]> {
  const saved = await supabase.rpc("save_day", { day, entries });
  if (saved.error) throw saved.error;
  return (saved.data as AssessmentRow[]).map(toAssessment);
}

/** Every precept and review the user has saved, as the text of one file. */
export async function loadHistoryFile(): Promise<string> {
  // Reviews first: a precept added in between is then only listed without reviews.
  const assessments = await loadAssessments("0001-01-01", "9999-12-31");
  return exportHistory(await loadVersions(), assessments);
}

/** Deletes every precept, review and setting the user has. Their sign-in stays. */
export async function eraseMyData(): Promise<void> {
  const { error } = await supabase.rpc("erase_my_data");
  if (error) throw error;
}

/** Deletes the account itself, with everything in it. */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
}

export async function loadTimeZones(): Promise<string[]> {
  const zones = await supabase.rpc("time_zones");
  if (zones.error) throw zones.error;
  return zones.data as string[];
}
