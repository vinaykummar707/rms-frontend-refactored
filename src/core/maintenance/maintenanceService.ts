import { supabase } from "@/integrations/supabase/client";
import {
  GLOBAL_MAINTENANCE_DEFAULT,
  GLOBAL_MAINTENANCE_KEY,
  buildMaintenanceMap,
} from "./maintenanceRegistry";
import type {
  MaintenancePageKey,
  MaintenanceRecord,
  MaintenanceUpsertPayload,
} from "./types";

function isMissingMaintenanceSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; message?: unknown };
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

export interface MaintenanceFetchResult {
  migrated: boolean;
  records: MaintenanceRecord[];
  map: Record<string, MaintenanceRecord>;
}

/**
 * Fetches all maintenance toggles from Supabase.
 * Falls back cleanly with disabled defaults when the SQL migration has not yet been applied.
 */
export async function fetchMaintenanceSettings(): Promise<MaintenanceFetchResult> {
  const { data, error } = await supabase
    .from("app_maintenance")
    .select("*")
    .order("scope", { ascending: true })
    .order("label", { ascending: true });

  if (isMissingMaintenanceSchemaError(error)) {
    const emptyMap = buildMaintenanceMap([]);
    return {
      migrated: false,
      records: Object.values(emptyMap),
      map: emptyMap,
    };
  }

  if (error) {
    throw error;
  }

  const rows = (data || []) as MaintenanceRecord[];
  const map = buildMaintenanceMap(rows);
  return {
    migrated: true,
    records: Object.values(map),
    map,
  };
}

/**
 * Unauthenticated-safe read for LoginPage to show platform-wide maintenance notice without blocking master login.
 */
export async function fetchGlobalMaintenanceStatus(): Promise<MaintenanceRecord> {
  const { data, error } = await supabase
    .from("app_maintenance")
    .select("*")
    .eq("key", GLOBAL_MAINTENANCE_KEY)
    .maybeSingle();

  if (isMissingMaintenanceSchemaError(error) || error || !data) {
    return { ...GLOBAL_MAINTENANCE_DEFAULT };
  }

  return data as MaintenanceRecord;
}

export async function upsertMaintenanceSetting(
  payload: MaintenanceUpsertPayload
): Promise<MaintenanceRecord> {
  const { data, error } = await supabase
    .from("app_maintenance")
    .upsert(
      {
        key: payload.key,
        scope: payload.scope,
        label: payload.label,
        description: payload.description ?? null,
        is_enabled: payload.is_enabled,
        title: payload.title?.trim() || null,
        message: payload.message?.trim() || null,
        estimated_end_at: payload.estimated_end_at || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" }
    )
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data as MaintenanceRecord;
}

export async function bulkSetPageMaintenance(
  keys: readonly MaintenancePageKey[],
  isEnabled: boolean,
  existingMap: Record<string, MaintenanceRecord>
): Promise<void> {
  const now = new Date().toISOString();
  const rows = keys.map((key) => {
    const existing = existingMap[key];
    return {
      key,
      scope: "page" as const,
      label: existing?.label || key,
      description: existing?.description ?? null,
      is_enabled: isEnabled,
      title: existing?.title ?? null,
      message: existing?.message ?? null,
      estimated_end_at: existing?.estimated_end_at ?? null,
      updated_at: now,
    };
  });

  const { error } = await supabase
    .from("app_maintenance")
    .upsert(rows, { onConflict: "key" });

  if (error) {
    throw error;
  }
}
