import { parseCoordinatePair } from "@/features/stops/utils/coordinates";

export interface DepotTerritoryBusRow {
  id: string;
  depot_id: string | null;
  region_id?: string | null;
  active?: boolean | null;
}

export interface DepotTerritoryStopRow {
  id: string;
  name?: string | null;
  depot_id: string | null;
  up_latitude: string | number | null;
  up_longitude: string | number | null;
  down_latitude: string | number | null;
  down_longitude: string | number | null;
}

export interface DepotTerritoryRouteRow {
  id: string;
  depot_id: string | null;
  stops?: unknown;
}

export interface DepotStopPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface DepotTerritorySummary {
  depotId: string;
  depotName: string;
  regionId: string;
  regionName: string;
  busCount: number;
  activeBusCount: number;
  routeCount: number;
  stopCount: number;
  mappedStopCount: number;
  centroid: { lat: number; lng: number } | null;
  centroidSource: "stops" | "routes" | "none";
  stopPoints: DepotStopPoint[];
}

function parseSavedRouteCoords(rawStops: unknown): Array<{ lat: number; lng: number }> {
  let list: unknown[] = [];
  if (Array.isArray(rawStops)) {
    list = rawStops;
  } else if (typeof rawStops === "string" && rawStops.trim()) {
    try {
      const parsed = JSON.parse(rawStops);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  }

  const points: Array<{ lat: number; lng: number }> = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as {
      latitude?: string | number | null;
      longitude?: string | number | null;
    };
    const coords = parseCoordinatePair(rec.latitude, rec.longitude);
    if (coords) {
      points.push({ lat: coords.latitude, lng: coords.longitude });
    }
  }
  return points;
}

function computeCentroid(points: Array<{ lat: number; lng: number }>): { lat: number; lng: number } | null {
  if (!points.length) return null;
  let latSum = 0;
  let lngSum = 0;
  for (const pt of points) {
    latSum += pt.lat;
    lngSum += pt.lng;
  }
  return {
    lat: latSum / points.length,
    lng: lngSum / points.length,
  };
}

export function buildDepotTerritorySummaries(params: {
  depots: Array<{ id: string; name: string; region_id: string }>;
  regions: Array<{ id: string; name: string }>;
  buses: DepotTerritoryBusRow[];
  routes: DepotTerritoryRouteRow[];
  stops: DepotTerritoryStopRow[];
}): DepotTerritorySummary[] {
  const { depots, regions, buses, routes, stops } = params;
  const regionMap = new Map(regions.map((r) => [r.id, r.name]));

  const busStatsByDepot = new Map<string, { total: number; active: number }>();
  for (const bus of buses) {
    if (!bus.depot_id) continue;
    const prev = busStatsByDepot.get(bus.depot_id) ?? { total: 0, active: 0 };
    prev.total += 1;
    if (bus.active !== false) prev.active += 1;
    busStatsByDepot.set(bus.depot_id, prev);
  }

  const routeStatsByDepot = new Map<string, { count: number; routePoints: Array<{ lat: number; lng: number }> }>();
  for (const route of routes) {
    if (!route.depot_id) continue;
    const prev = routeStatsByDepot.get(route.depot_id) ?? { count: 0, routePoints: [] };
    prev.count += 1;
    prev.routePoints.push(...parseSavedRouteCoords(route.stops));
    routeStatsByDepot.set(route.depot_id, prev);
  }

  const stopStatsByDepot = new Map<
    string,
    { total: number; mapped: number; points: DepotStopPoint[] }
  >();
  for (const stop of stops) {
    if (!stop.depot_id) continue;
    const prev = stopStatsByDepot.get(stop.depot_id) ?? { total: 0, mapped: 0, points: [] };
    prev.total += 1;
    const coords =
      parseCoordinatePair(stop.up_latitude, stop.up_longitude) ??
      parseCoordinatePair(stop.down_latitude, stop.down_longitude);
    if (coords) {
      prev.mapped += 1;
      prev.points.push({
        id: stop.id,
        name: stop.name?.trim() || "Stop",
        lat: coords.latitude,
        lng: coords.longitude,
      });
    }
    stopStatsByDepot.set(stop.depot_id, prev);
  }

  return depots.map((depot) => {
    const busStat = busStatsByDepot.get(depot.id) ?? { total: 0, active: 0 };
    const routeStat = routeStatsByDepot.get(depot.id) ?? { count: 0, routePoints: [] };
    const stopStat = stopStatsByDepot.get(depot.id) ?? { total: 0, mapped: 0, points: [] };

    const stopCentroid = computeCentroid(stopStat.points);
    const routeCentroid = !stopCentroid ? computeCentroid(routeStat.routePoints) : null;

    return {
      depotId: depot.id,
      depotName: depot.name,
      regionId: depot.region_id,
      regionName: regionMap.get(depot.region_id) ?? "Unassigned Region",
      busCount: busStat.total,
      activeBusCount: busStat.active,
      routeCount: routeStat.count,
      stopCount: stopStat.total,
      mappedStopCount: stopStat.mapped,
      centroid: stopCentroid ?? routeCentroid,
      centroidSource: stopCentroid ? "stops" : routeCentroid ? "routes" : "none",
      stopPoints: stopStat.points,
    };
  });
}
