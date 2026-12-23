import type {
  BulkAssignmentMode,
  IBulkAssignmentImpact,
} from "@/shared/types/routeAssignment";

/**
 * Pure diff estimator used by both Single-Bus Edit and Multi-Bus Bulk Assign Studio
 * to preview exact additions, removals, and skipped duplicates before writing to Supabase.
 */
export function computeBulkAssignmentImpact(
  busIds: readonly string[],
  routeIds: readonly string[],
  mode: BulkAssignmentMode,
  existingRouteIdsByBus: ReadonlyMap<string, ReadonlySet<string>>
): IBulkAssignmentImpact {
  const uniqueBuses = Array.from(new Set(busIds.filter(Boolean)));
  const uniqueRoutes = Array.from(new Set(routeIds.filter(Boolean)));
  const targetRouteSet = new Set(uniqueRoutes);

  let toAdd = 0;
  let toRemove = 0;
  let alreadyAssigned = 0;
  let unchanged = 0;

  for (const busId of uniqueBuses) {
    const existing = existingRouteIdsByBus.get(busId) ?? new Set<string>();

    if (mode === "add") {
      for (const routeId of uniqueRoutes) {
        if (existing.has(routeId)) {
          alreadyAssigned += 1;
        } else {
          toAdd += 1;
        }
      }
      unchanged += existing.size;
    } else if (mode === "replace") {
      for (const routeId of uniqueRoutes) {
        if (existing.has(routeId)) {
          unchanged += 1;
          alreadyAssigned += 1;
        } else {
          toAdd += 1;
        }
      }
      for (const existingRouteId of existing) {
        if (!targetRouteSet.has(existingRouteId)) {
          toRemove += 1;
        }
      }
    } else {
      for (const routeId of uniqueRoutes) {
        if (existing.has(routeId)) {
          toRemove += 1;
        }
      }
      for (const existingRouteId of existing) {
        if (!targetRouteSet.has(existingRouteId)) {
          unchanged += 1;
        }
      }
    }
  }

  return {
    mode,
    busesAffected: uniqueBuses.length,
    routesTargeted: uniqueRoutes.length,
    toAdd,
    toRemove,
    alreadyAssigned,
    unchanged,
  };
}
