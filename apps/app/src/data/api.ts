import {
  changePreceptsOperations,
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

export async function loadTimeZones(): Promise<string[]> {
  const zones = await supabase.rpc("time_zones");
  if (zones.error) throw zones.error;
  return zones.data as string[];
}
