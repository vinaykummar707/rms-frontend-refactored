import { useMemo } from "react";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import type { Coordinates } from "@/features/stops/utils/coordinates";
import {
  fetchRoadRoute,
  roadRoutingConfigured,
  type RoadRoute,
} from "../services/roadRoutingService";
import { assembleRoadJourney, type buildJourneyGeometry } from "./journeyGeometry";

function combineRoadRoutes(results: UseQueryResult<RoadRoute, Error>[]) {
  return {
    data: results.map((result) => result.data),
    pending: results.some((result) => result.isPending && !result.isPaused),
    error: results.find((result) => result.isError)?.error,
    retries: results.filter((result) => result.isError).map((result) => result.refetch),
  };
}

export function useJourneyRoadRoute(
  geometry: ReturnType<typeof buildJourneyGeometry>,
  mapReady: boolean,
  guidePoints: ReadonlyMap<number, Coordinates>,
) {
  const { baseRequests, edits, editRequests } = useMemo(() => {
    const edits = new Map<number, string>();
    for (const [index, point] of guidePoints) {
      const from = geometry.points[index - 1];
      const to = geometry.points[index];
      if (!from || !to) continue;
      edits.set(index, `${from.lat},${from.lng}|${point.latitude},${point.longitude}|${to.lat},${to.lng}`);
    }
    return {
      baseRequests: Array.from(new Set(geometry.sections.map((section) => section.waypoints))),
      edits,
      editRequests: Array.from(new Set(edits.values())),
    };
  }, [geometry, guidePoints]);
  const enabled = mapReady && roadRoutingConfigured;
  const requests = [
    ...baseRequests.map((waypoints) => ({ waypoints, mode: "through_stop" as const })),
    ...editRequests.map((waypoints) => ({ waypoints, mode: "pass_through" as const })),
  ];
  const { data, error, pending, retries } = useQueries({
    queries: requests.map(({ waypoints, mode }) => ({
      queryKey: ["journey-road-route", mode === "through_stop" ? "google-routes-drive" : "google-routes-drive-shaped", waypoints],
      queryFn: async ({ signal }) => {
        // Route edits can arrive in bursts. Cancel superseded requests before they use credits.
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        signal.throwIfAborted();
        return fetchRoadRoute(waypoints, signal, mode);
      },
      enabled,
      staleTime: 15 * 60 * 1000,
      retry: false,
      refetchOnWindowFocus: false,
    })),
    combine: combineRoadRoutes,
  });

  const roadJourney = useMemo(() => {
    const routes = new Map<string, RoadRoute>();
    baseRequests.forEach((waypoints, index) => {
      const route = data[index];
      if (route) routes.set(waypoints, route);
    });
    const shaped = new Map(editRequests.map((waypoints, index) => [waypoints, data[baseRequests.length + index]]));
    const editedLegs = new Map(Array.from(edits, ([index, waypoints]) => [index, shaped.get(waypoints)]));
    return assembleRoadJourney(geometry, routes, editedLegs);
  }, [baseRequests, data, editRequests, edits, geometry]);

  return {
    ...roadJourney,
    isRouting: enabled && pending,
    error,
    retry: () => { for (const refetch of retries) void refetch(); },
  };
}
