import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { IDepot } from "@/shared/types/depot";
import type { IRegion } from "@/shared/types/region";
import {
  buildDepotTerritorySummaries,
  type DepotTerritoryBusRow,
  type DepotTerritoryRouteRow,
  type DepotTerritoryStopRow,
} from "../utils/depotTerritory";

export function useDepotTerritoryStats(params: {
  organizationId?: string | null;
  regions: IRegion[];
  depots: IDepot[];
  enabled?: boolean;
}) {
  const { organizationId, regions, depots, enabled = true } = params;
  const depotIds = useMemo(() => depots.map((d) => d.id), [depots]);

  const query = useQuery({
    queryKey: ["depot-territory-stats", organizationId, depotIds],
    enabled: Boolean(organizationId && depotIds.length > 0 && enabled),
    staleTime: 60_000,
    queryFn: async () => {
      if (!organizationId || depotIds.length === 0) {
        return {
          buses: [] as DepotTerritoryBusRow[],
          routes: [] as DepotTerritoryRouteRow[],
          stops: [] as DepotTerritoryStopRow[],
        };
      }

      const [busesRes, routesRes, stopsRes] = await Promise.all([
        supabase
          .from("buses")
          .select("id, depot_id, region_id, active")
          .in("depot_id", depotIds),
        supabase
          .from("routes")
          .select("id, depot_id, stops")
          .in("depot_id", depotIds),
        supabase
          .from("stops")
          .select("id, name, depot_id, up_latitude, up_longitude, down_latitude, down_longitude")
          .in("depot_id", depotIds),
      ]);

      if (busesRes.error) throw busesRes.error;
      if (routesRes.error) throw routesRes.error;
      if (stopsRes.error) throw stopsRes.error;

      return {
        buses: (busesRes.data ?? []) as DepotTerritoryBusRow[],
        routes: (routesRes.data ?? []) as DepotTerritoryRouteRow[],
        stops: (stopsRes.data ?? []) as DepotTerritoryStopRow[],
      };
    },
  });

  const summaries = useMemo(() => {
    return buildDepotTerritorySummaries({
      depots,
      regions,
      buses: query.data?.buses ?? [],
      routes: query.data?.routes ?? [],
      stops: query.data?.stops ?? [],
    });
  }, [depots, query.data, regions]);

  return {
    summaries,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
