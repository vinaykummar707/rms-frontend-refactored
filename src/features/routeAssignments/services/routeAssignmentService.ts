import { supabase } from "@/integrations/supabase/client";
import type {
  IBulkAssignRoutesParams,
  IBulkAssignRoutesResult,
  IBusRouteAssignment,
} from "@/shared/types/routeAssignment";

export { computeBulkAssignmentImpact } from "../utils/assignmentImpact";

const BUS_ID_CHUNK_SIZE = 150;

export function isMissingRouteAssignmentsTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    (msg.includes("bus_route_assignments") && msg.includes("does not exist")) ||
    msg.includes("could not find the table 'public.bus_route_assignments'")
  );
}

export function isMissingBulkRpcError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "PGRST202" ||
    msg.includes("could not find the function") ||
    (code === "42883" && msg.includes("bulk_assign_routes_to_buses"))
  );
}

export function mapRouteAssignmentError(error: unknown): Error {
  if (error instanceof Error) return error;
  const err = error as { message?: string; code?: string; details?: string } | null;
  const message = String(err?.message || "");
  const code = String(err?.code || "");

  if (message.includes("same organization and depot")) {
    return new Error(
      "Selected routes and buses must belong to the same organization and depot."
    );
  }
  if (message.includes("same customer")) {
    return new Error(
      "Personal buses can only be assigned routes owned by the same customer."
    );
  }
  if (message.includes("Access denied")) {
    return new Error(
      "You do not have permission to modify route assignments for one or more selected buses."
    );
  }
  if (isMissingRouteAssignmentsTableError(error)) {
    return new Error(
      "Route Assignments table (public.bus_route_assignments) was not found. Run supabase/migrations/20261222_create_route_assignments.sql and reload PostgREST schema."
    );
  }

  const formatted = code ? `[${code}] ${message}` : message;
  return new Error(formatted || "Route assignment operation failed.");
}

export interface FetchAssignmentsResponse {
  migrated: boolean;
  assignments: IBusRouteAssignment[];
}

export async function fetchBusRouteAssignments(
  busIds: string[]
): Promise<FetchAssignmentsResponse> {
  const uniqueIds = Array.from(new Set(busIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { migrated: true, assignments: [] };
  }

  const allRows: IBusRouteAssignment[] = [];

  for (let i = 0; i < uniqueIds.length; i += BUS_ID_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + BUS_ID_CHUNK_SIZE);
    const { data, error } = await supabase
      .from("bus_route_assignments")
      .select("*")
      .in("bus_id", chunk)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      if (isMissingRouteAssignmentsTableError(error)) {
        return { migrated: false, assignments: [] };
      }
      throw mapRouteAssignmentError(error);
    }

    if (data) {
      allRows.push(...(data as IBusRouteAssignment[]));
    }
  }

  return { migrated: true, assignments: allRows };
}

/**
 * Direct RLS-enforced fallback used when PostgREST schema cache has not yet
 * picked up the bulk_assign_routes_to_buses RPC.
 */
async function bulkAssignViaTableFallback(
  busIds: string[],
  routeIds: string[],
  mode: IBulkAssignRoutesParams["mode"]
): Promise<IBulkAssignRoutesResult> {
  const { data: existingRows, error: fetchError } = await supabase
    .from("bus_route_assignments")
    .select("bus_id, route_id")
    .in("bus_id", busIds);

  if (fetchError) {
    throw mapRouteAssignmentError(fetchError);
  }

  const existingByBus = new Map<string, Set<string>>();
  for (const row of (existingRows || []) as Array<{ bus_id: string; route_id: string }>) {
    const set = existingByBus.get(row.bus_id) ?? new Set<string>();
    set.add(row.route_id);
    existingByBus.set(row.bus_id, set);
  }

  let inserted = 0;
  let deleted = 0;

  if (mode === "remove") {
    const toDeleteCount = busIds.reduce((sum, busId) => {
      const existing = existingByBus.get(busId);
      if (!existing) return sum;
      return sum + routeIds.filter((rId) => existing.has(rId)).length;
    }, 0);

    const { error: deleteError } = await supabase
      .from("bus_route_assignments")
      .delete()
      .in("bus_id", busIds)
      .in("route_id", routeIds);

    if (deleteError) {
      throw mapRouteAssignmentError(deleteError);
    }
    deleted = toDeleteCount;
  } else if (mode === "replace") {
    const routeSet = new Set(routeIds);

    for (const busId of busIds) {
      const existing = existingByBus.get(busId) ?? new Set<string>();
      const staleRouteIds = Array.from(existing).filter((rId) => !routeSet.has(rId));
      if (staleRouteIds.length > 0) {
        const { error: delErr } = await supabase
          .from("bus_route_assignments")
          .delete()
          .eq("bus_id", busId)
          .in("route_id", staleRouteIds);
        if (delErr) {
          throw mapRouteAssignmentError(delErr);
        }
        deleted += staleRouteIds.length;
      }
    }

    const rowsToInsert: Array<{
      bus_id: string;
      route_id: string;
      display_order: number;
    }> = [];
    for (const busId of busIds) {
      const existing = existingByBus.get(busId) ?? new Set<string>();
      routeIds.forEach((routeId, idx) => {
        if (!existing.has(routeId)) {
          rowsToInsert.push({
            bus_id: busId,
            route_id: routeId,
            display_order: idx,
          });
        }
      });
    }

    if (rowsToInsert.length > 0) {
      const { error: upsertErr } = await supabase
        .from("bus_route_assignments")
        .upsert(rowsToInsert, {
          onConflict: "bus_id,route_id",
          ignoreDuplicates: true,
        });
      if (upsertErr) {
        throw mapRouteAssignmentError(upsertErr);
      }
      inserted = rowsToInsert.length;
    }
  } else {
    // add
    const rowsToInsert: Array<{
      bus_id: string;
      route_id: string;
      display_order: number;
    }> = [];
    for (const busId of busIds) {
      const existing = existingByBus.get(busId) ?? new Set<string>();
      routeIds.forEach((routeId, idx) => {
        if (!existing.has(routeId)) {
          rowsToInsert.push({
            bus_id: busId,
            route_id: routeId,
            display_order: idx,
          });
        }
      });
    }

    if (rowsToInsert.length > 0) {
      const { error: upsertErr } = await supabase
        .from("bus_route_assignments")
        .upsert(rowsToInsert, {
          onConflict: "bus_id,route_id",
          ignoreDuplicates: true,
        });
      if (upsertErr) {
        throw mapRouteAssignmentError(upsertErr);
      }
      inserted = rowsToInsert.length;
    }
  }

  return {
    mode,
    buses_affected: busIds.length,
    routes_targeted: routeIds.length,
    inserted,
    deleted,
  };
}

export async function bulkAssignRoutesToBuses(
  params: IBulkAssignRoutesParams
): Promise<IBulkAssignRoutesResult> {
  const busIds = Array.from(new Set(params.busIds.filter(Boolean)));
  const routeIds = Array.from(new Set(params.routeIds.filter(Boolean)));

  if (busIds.length === 0) {
    throw new Error("Select at least one bus.");
  }
  if ((params.mode === "add" || params.mode === "remove") && routeIds.length === 0) {
    throw new Error("Select at least one route.");
  }

  const { data, error } = await supabase.rpc("bulk_assign_routes_to_buses", {
    p_bus_ids: busIds,
    p_route_ids: routeIds,
    p_mode: params.mode,
  });

  if (error) {
    if (isMissingBulkRpcError(error)) {
      return bulkAssignViaTableFallback(busIds, routeIds, params.mode);
    }
    throw mapRouteAssignmentError(error);
  }

  return (data as IBulkAssignRoutesResult) ?? {
    mode: params.mode,
    buses_affected: busIds.length,
    routes_targeted: routeIds.length,
    inserted: 0,
    deleted: 0,
  };
}

export async function replaceBusRoutes(
  busId: string,
  routeIds: string[]
): Promise<IBulkAssignRoutesResult> {
  return bulkAssignRoutesToBuses({
    busIds: [busId],
    routeIds,
    mode: "replace",
  });
}

export async function removeRouteFromBus(
  busId: string,
  routeId: string
): Promise<IBulkAssignRoutesResult> {
  return bulkAssignRoutesToBuses({
    busIds: [busId],
    routeIds: [routeId],
    mode: "remove",
  });
}

export async function clearBusesRoutes(
  busIds: string[]
): Promise<IBulkAssignRoutesResult> {
  return bulkAssignRoutesToBuses({
    busIds,
    routeIds: [],
    mode: "replace",
  });
}
