import { useCallback, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/core/auth/authStore";
import { useAccess } from "@/core/access/useAccess";
import { subscribeToTableChanges } from "@/integrations/supabase/realtime";
import {
  GLOBAL_MAINTENANCE_DEFAULT,
  GLOBAL_MAINTENANCE_KEY,
  PAGE_MAINTENANCE_TARGETS,
  buildMaintenanceMap,
  resolveMaintenanceState,
} from "./maintenanceRegistry";
import {
  fetchGlobalMaintenanceStatus,
  fetchMaintenanceSettings,
} from "./maintenanceService";
import type { MaintenancePageKey } from "./types";

export const MAINTENANCE_QUERY_KEY = ["app-maintenance-settings"] as const;
export const GLOBAL_MAINTENANCE_QUERY_KEY = ["app-maintenance-global"] as const;

/**
 * Authenticated live maintenance hook backed by React Query + Supabase Realtime.
 */
export function useMaintenance() {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { isSuperAdmin } = useAccess();

  const query = useQuery({
    queryKey: MAINTENANCE_QUERY_KEY,
    queryFn: fetchMaintenanceSettings,
    enabled: isAuthenticated,
    staleTime: 1000 * 30,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubscribe = subscribeToTableChanges(
      { table: "app_maintenance", event: "*" },
      () => {
        queryClient.invalidateQueries({ queryKey: MAINTENANCE_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: GLOBAL_MAINTENANCE_QUERY_KEY });
      }
    );

    return unsubscribe;
  }, [isAuthenticated, queryClient]);

  const map = useMemo(
    () => query.data?.map ?? buildMaintenanceMap([]),
    [query.data]
  );

  const globalRecord = map[GLOBAL_MAINTENANCE_KEY] ?? GLOBAL_MAINTENANCE_DEFAULT;
  const isGlobalMaintenance = Boolean(globalRecord.is_enabled);

  const activePageCount = useMemo(
    () =>
      PAGE_MAINTENANCE_TARGETS.filter((t) => Boolean(map[t.key]?.is_enabled)).length,
    [map]
  );

  const isPageInMaintenance = useCallback(
    (pageKey?: MaintenancePageKey | string) =>
      Boolean(pageKey && map[pageKey]?.is_enabled),
    [map]
  );

  const evaluatePage = useCallback(
    (pageKey?: MaintenancePageKey | string) =>
      resolveMaintenanceState(map, pageKey, isSuperAdmin),
    [map, isSuperAdmin]
  );

  return {
    migrated: query.data?.migrated ?? true,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    refetch: query.refetch,
    map,
    globalRecord,
    isGlobalMaintenance,
    activePageCount,
    isSuperAdmin,
    isPageInMaintenance,
    evaluatePage,
  };
}

/**
 * Lightweight hook safe on unauthenticated /login to surface global maintenance notice.
 */
export function useGlobalMaintenanceStatus() {
  return useQuery({
    queryKey: GLOBAL_MAINTENANCE_QUERY_KEY,
    queryFn: fetchGlobalMaintenanceStatus,
    staleTime: 1000 * 30,
    refetchOnWindowFocus: true,
  });
}
