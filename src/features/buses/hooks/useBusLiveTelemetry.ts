import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { subscribeToTableChanges } from "@/integrations/supabase/realtime";
import {
  fetchBusPacketHistory,
  fetchDepotBusTelemetryLatest,
  normalizeTelemetryRow,
} from "../services/busTelemetryService";
import type { IBusTelemetryLatest, IBusTelemetryPacket } from "@/shared/types/bus";

export function useDepotBusLiveTelemetry(params: {
  depotId?: string | null;
  organizationId?: string | null;
  busIds?: string[];
  enabled?: boolean;
}) {
  const { depotId, organizationId, busIds = [], enabled = true } = params;
  const queryClient = useQueryClient();
  const busIdsKey = busIds.filter(Boolean).join(",");
  const hasPersonalBusFilter = !depotId && !organizationId && busIds.length > 0;

  const queryKey = useMemo(
    () =>
      [
        "bus-telemetry-latest",
        depotId ?? "",
        organizationId ?? "",
        hasPersonalBusFilter ? busIdsKey : "",
      ] as const,
    [depotId, organizationId, hasPersonalBusFilter, busIdsKey]
  );

  const query = useQuery({
    queryKey,
    enabled: Boolean(enabled && (depotId || organizationId || hasPersonalBusFilter)),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    queryFn: () => fetchDepotBusTelemetryLatest(depotId, organizationId, busIds),
  });

  useEffect(() => {
    const realtimeFilter = depotId
      ? `depot_id=eq.${depotId}`
      : organizationId
        ? `organization_id=eq.${organizationId}`
        : undefined;
    if (!enabled || (!realtimeFilter && !hasPersonalBusFilter)) return;
    const allowedBusSet = hasPersonalBusFilter ? new Set(busIds) : null;

    const unsubscribe = subscribeToTableChanges<
      IBusTelemetryLatest & Record<string, unknown>
    >(
      {
        table: "bus_telemetry_latest",
        event: "*",
        ...(realtimeFilter ? { filter: realtimeFilter } : {}),
      },
      ({ eventType, new: nextRow, old }) => {
        const targetId = eventType === "DELETE" ? old.bus_id : nextRow?.bus_id;
        if (allowedBusSet && (!targetId || !allowedBusSet.has(String(targetId)))) {
          return;
        }
        queryClient.setQueryData<IBusTelemetryLatest[]>(queryKey, (prev = []) => {
          if (eventType === "DELETE") {
            const removedId = old.bus_id;
            return removedId ? prev.filter((item) => item.bus_id !== removedId) : prev;
          }
          if (!nextRow?.bus_id) return prev;
          const normalized = normalizeTelemetryRow(nextRow);
          const idx = prev.findIndex((item) => item.bus_id === normalized.bus_id);
          if (idx === -1) return [normalized, ...prev];
          const updated = [...prev];
          updated[idx] = normalized;
          return updated;
        });
      }
    );

    return unsubscribe;
  }, [depotId, enabled, organizationId, hasPersonalBusFilter, busIdsKey, busIds, queryClient, queryKey]);

  const telemetryByBusId = useMemo(() => {
    const map = new Map<string, IBusTelemetryLatest>();
    for (const row of query.data ?? []) {
      map.set(row.bus_id, row);
    }
    return map;
  }, [query.data]);

  return {
    latestList: query.data ?? [],
    telemetryByBusId,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useBusPacketStream(busId?: string | null, enabled = true) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["bus-telemetry-packets", busId ?? ""] as const,
    [busId]
  );

  const query = useQuery({
    queryKey,
    enabled: Boolean(enabled && busId),
    staleTime: 10_000,
    queryFn: () => fetchBusPacketHistory(busId!, 50),
  });

  useEffect(() => {
    if (!enabled || !busId) return;

    const unsubscribe = subscribeToTableChanges<
      IBusTelemetryPacket & Record<string, unknown>
    >(
      {
        table: "bus_telemetry_packets",
        event: "INSERT",
        filter: `bus_id=eq.${busId}`,
      },
      ({ new: packet }) => {
        if (!packet?.id) return;
        const normalized = normalizeTelemetryRow(packet);
        queryClient.setQueryData<IBusTelemetryPacket[]>(queryKey, (prev = []) => {
          if (prev.some((p) => p.id === normalized.id)) return prev;
          return [normalized, ...prev].slice(0, 50);
        });
      }
    );

    return unsubscribe;
  }, [busId, enabled, queryClient, queryKey]);

  return {
    packets: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
