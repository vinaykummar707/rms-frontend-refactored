import { supabase } from "@/integrations/supabase/client";
import type {
  IBusDailySummary,
  IBusTelemetryAlert,
  IBusTelemetryLatest,
  IBusTelemetryPacket,
  IBusWithCameras,
} from "@/shared/types/bus";

export type BusTelemetryStatus = "moving" | "idle" | "fault" | "offline" | "none";

const STALE_PACKET_MS = 2 * 60 * 1000;

export function getBusTelemetryStatus(
  latest?: IBusTelemetryLatest | null,
  nowMs = Date.now()
): BusTelemetryStatus {
  if (!latest) return "none";

  const timestampStr = latest.received_at || latest.recorded_at;
  const ageMs = timestampStr ? nowMs - new Date(timestampStr).getTime() : Infinity;
  const hasFaults = Array.isArray(latest.dtc_codes) && latest.dtc_codes.length > 0;

  if (Number.isNaN(ageMs) || ageMs > STALE_PACKET_MS) {
    return hasFaults ? "fault" : "offline";
  }
  if (hasFaults) return "fault";

  const speed = Number(latest.speed_kmh ?? 0);
  if (speed >= 2) return "moving";
  return "idle";
}

export function formatPacketAge(isoTimestamp?: string | null, nowMs = Date.now()): string {
  if (!isoTimestamp) return "No packet";
  const ts = new Date(isoTimestamp).getTime();
  if (Number.isNaN(ts)) return "Unknown";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export function normalizeTelemetryRow<T extends Partial<IBusTelemetryLatest>>(row: T): T {
  return {
    ...row,
    latitude: row.latitude !== null && row.latitude !== undefined ? Number(row.latitude) : null,
    longitude: row.longitude !== null && row.longitude !== undefined ? Number(row.longitude) : null,
    speed_kmh: row.speed_kmh !== null && row.speed_kmh !== undefined ? Number(row.speed_kmh) : null,
    heading_deg: row.heading_deg !== null && row.heading_deg !== undefined ? Number(row.heading_deg) : null,
    coolant_temp_c: row.coolant_temp_c !== null && row.coolant_temp_c !== undefined ? Number(row.coolant_temp_c) : null,
    fuel_level_pct: row.fuel_level_pct !== null && row.fuel_level_pct !== undefined ? Number(row.fuel_level_pct) : null,
    battery_voltage: row.battery_voltage !== null && row.battery_voltage !== undefined ? Number(row.battery_voltage) : null,
    odometer_km: row.odometer_km !== null && row.odometer_km !== undefined ? Number(row.odometer_km) : null,
    dtc_codes: Array.isArray(row.dtc_codes) ? row.dtc_codes : [],
    can_payload:
      row.can_payload && typeof row.can_payload === "object"
        ? (row.can_payload as Record<string, unknown>)
        : {},
  };
}

export async function fetchDepotBusTelemetryLatest(
  depotId?: string | null,
  organizationId?: string | null,
  busIds?: string[]
): Promise<IBusTelemetryLatest[]> {
  let query = supabase.from("bus_telemetry_latest").select("*");

  if (depotId) {
    query = query.eq("depot_id", depotId);
  }
  if (organizationId) {
    query = query.eq("organization_id", organizationId);
  }
  if (!depotId && !organizationId) {
    if (!busIds || busIds.length === 0) return [];
    query = query.in("bus_id", busIds);
  }

  const { data, error } = await query;
  if (error) throw error;
  return ((data ?? []) as IBusTelemetryLatest[]).map((row) => normalizeTelemetryRow(row));
}

export async function fetchBusPacketHistory(
  busId: string,
  limit = 40
): Promise<IBusTelemetryPacket[]> {
  const { data, error } = await supabase
    .from("bus_telemetry_packets")
    .select("*")
    .eq("bus_id", busId)
    .order("recorded_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data ?? []) as IBusTelemetryPacket[]).map((row) => normalizeTelemetryRow(row));
}

export async function fetchBusWithCamerasById(
  busId: string
): Promise<IBusWithCameras | null> {
  const { data, error } = await supabase
    .from("buses")
    .select("*, bus_cameras(*)")
    .eq("id", busId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const bus = data as IBusWithCameras;
  return {
    ...bus,
    bus_cameras: (bus.bus_cameras || [])
      .slice()
      .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)),
  };
}

function isMissingTableError(error: unknown): boolean {
  const msg = String((error as { message?: string })?.message || "").toLowerCase();
  const code = String((error as { code?: string })?.code || "");
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  );
}

export async function fetchBusPacketsByRange(
  busId: string,
  days: number,
  limit = 1500
): Promise<IBusTelemetryPacket[]> {
  const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("bus_telemetry_packets")
    .select("*")
    .eq("bus_id", busId)
    .gte("recorded_at", sinceIso)
    .order("recorded_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data ?? []) as IBusTelemetryPacket[]).map((row) =>
    normalizeTelemetryRow(row)
  );
}

export async function fetchBusTelemetryAlerts(
  busId: string,
  days: number,
  limit = 100
): Promise<IBusTelemetryAlert[]> {
  const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("bus_telemetry_alerts")
    .select("*")
    .eq("bus_id", busId)
    .gte("recorded_at", sinceIso)
    .order("recorded_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
  return (data ?? []) as IBusTelemetryAlert[];
}

export async function fetchBusDailySummaries(
  busId: string,
  days: number
): Promise<IBusDailySummary[]> {
  const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const { data, error } = await supabase
    .from("bus_daily_summaries")
    .select("*")
    .eq("bus_id", busId)
    .gte("summary_date", sinceDate)
    .order("summary_date", { ascending: true });

  if (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
  return (data ?? []) as IBusDailySummary[];
}

export async function updateBusTelemetryAlertStatus(
  alertId: string,
  action: "acknowledge" | "resolve",
  userId?: string | null
): Promise<void> {
  const nowIso = new Date().toISOString();
  const updates =
    action === "acknowledge"
      ? { acknowledged_at: nowIso, ...(userId ? { acknowledged_by: userId } : {}) }
      : {
          acknowledged_at: nowIso,
          resolved_at: nowIso,
          ...(userId ? { acknowledged_by: userId } : {}),
        };

  const { error } = await supabase
    .from("bus_telemetry_alerts")
    .update(updates)
    .eq("id", alertId);

  if (error) throw error;
}
