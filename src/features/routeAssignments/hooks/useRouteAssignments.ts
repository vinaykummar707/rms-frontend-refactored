import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/core/notifications/notificationService";
import type { IRoute } from "@/shared/types/route";
import type {
  IBulkAssignRoutesParams,
  IBulkAssignRoutesResult,
  IBusRouteAssignment,
} from "@/shared/types/routeAssignment";
import {
  bulkAssignRoutesToBuses,
  clearBusesRoutes,
  fetchBusRouteAssignments,
  removeRouteFromBus,
  replaceBusRoutes,
} from "../services/routeAssignmentService";

export const ROUTE_ASSIGNMENTS_QUERY_KEY = ["bus-route-assignments"] as const;

export interface UseRouteAssignmentsOptions {
  busIds: string[];
  routes?: IRoute[];
  enabled?: boolean;
}

export function useRouteAssignments({
  busIds,
  routes = [],
  enabled = true,
}: UseRouteAssignmentsOptions) {
  const queryClient = useQueryClient();

  const sortedBusIds = useMemo(
    () => Array.from(new Set(busIds.filter(Boolean))).sort(),
    [busIds]
  );
  const busIdsKey = sortedBusIds.join(",");

  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: [...ROUTE_ASSIGNMENTS_QUERY_KEY, busIdsKey],
    queryFn: () => fetchBusRouteAssignments(sortedBusIds),
    enabled: enabled && sortedBusIds.length > 0,
    staleTime: 15_000,
  });

  const migrated = data?.migrated ?? true;
  const assignments = useMemo<IBusRouteAssignment[]>(
    () => data?.assignments ?? [],
    [data?.assignments]
  );

  const routeById = useMemo(() => {
    const map = new Map<string, IRoute>();
    for (const r of routes) {
      map.set(r.id, r);
    }
    return map;
  }, [routes]);

  const assignmentsByBusId = useMemo(() => {
    const map = new Map<string, IBusRouteAssignment[]>();
    for (const item of assignments) {
      const list = map.get(item.bus_id) ?? [];
      list.push(item);
      map.set(item.bus_id, list);
    }
    return map;
  }, [assignments]);

  const assignedRouteIdsByBusId = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const item of assignments) {
      const set = map.get(item.bus_id) ?? new Set<string>();
      set.add(item.route_id);
      map.set(item.bus_id, set);
    }
    return map;
  }, [assignments]);

  const assignedBusIdsByRouteId = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const item of assignments) {
      const set = map.get(item.route_id) ?? new Set<string>();
      set.add(item.bus_id);
      map.set(item.route_id, set);
    }
    return map;
  }, [assignments]);

  const routesByBusId = useMemo(() => {
    const map = new Map<string, IRoute[]>();
    for (const [busId, rows] of assignmentsByBusId.entries()) {
      const matched: IRoute[] = [];
      for (const row of rows) {
        const route = routeById.get(row.route_id);
        if (route) matched.push(route);
      }
      map.set(busId, matched);
    }
    return map;
  }, [assignmentsByBusId, routeById]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ROUTE_ASSIGNMENTS_QUERY_KEY });
  };

  const bulkAssignMutation = useMutation<
    IBulkAssignRoutesResult,
    Error,
    IBulkAssignRoutesParams
  >({
    mutationFn: bulkAssignRoutesToBuses,
    onSuccess: (result) => {
      invalidate();
      if (result.mode === "add") {
        notify.success(
          `Assigned routes across ${result.buses_affected} bus(es)`,
          result.inserted > 0
            ? `${result.inserted} new assignment(s) added.`
            : "Selected routes were already assigned to those buses."
        );
      } else if (result.mode === "replace") {
        notify.success(
          `Updated route assignments for ${result.buses_affected} bus(es)`,
          `${result.inserted} added, ${result.deleted} removed.`
        );
      } else {
        notify.success(
          `Removed ${result.deleted} route assignment(s)`,
          `Updated ${result.buses_affected} bus(es).`
        );
      }
    },
    onError: (err) => {
      notify.error(err.message || "Failed to update route assignments");
    },
  });

  const replaceBusRoutesMutation = useMutation<
    IBulkAssignRoutesResult,
    Error,
    { busId: string; routeIds: string[] }
  >({
    mutationFn: ({ busId, routeIds }) => replaceBusRoutes(busId, routeIds),
    onSuccess: (result) => {
      invalidate();
      notify.success(
        "Bus route assignments saved",
        `${result.routes_targeted} route(s) assigned (${result.inserted} added, ${result.deleted} removed).`
      );
    },
    onError: (err) => {
      notify.error(err.message || "Failed to save bus route assignments");
    },
  });

  const removeSingleMutation = useMutation<
    IBulkAssignRoutesResult,
    Error,
    { busId: string; routeId: string }
  >({
    mutationFn: ({ busId, routeId }) => removeRouteFromBus(busId, routeId),
    onSuccess: () => {
      invalidate();
      notify.success("Route unassigned from bus");
    },
    onError: (err) => {
      notify.error(err.message || "Failed to remove route assignment");
    },
  });

  const clearBusesMutation = useMutation<
    IBulkAssignRoutesResult,
    Error,
    string[]
  >({
    mutationFn: clearBusesRoutes,
    onSuccess: (result) => {
      invalidate();
      notify.success(
        `Cleared ${result.deleted} route assignment(s)`,
        `Across ${result.buses_affected} bus(es).`
      );
    },
    onError: (err) => {
      notify.error(err.message || "Failed to clear bus route assignments");
    },
  });

  return {
    migrated,
    assignments,
    assignmentsByBusId,
    assignedRouteIdsByBusId,
    assignedBusIdsByRouteId,
    routesByBusId,
    isLoading,
    isError,
    refetch,
    bulkAssign: bulkAssignMutation.mutateAsync,
    isBulkAssigning: bulkAssignMutation.isPending,
    replaceBusRoutes: replaceBusRoutesMutation.mutateAsync,
    isReplacingBusRoutes: replaceBusRoutesMutation.isPending,
    removeRouteFromBus: removeSingleMutation.mutateAsync,
    isRemovingSingle: removeSingleMutation.isPending,
    clearBusesRoutes: clearBusesMutation.mutateAsync,
    isClearingBuses: clearBusesMutation.isPending,
  };
}
