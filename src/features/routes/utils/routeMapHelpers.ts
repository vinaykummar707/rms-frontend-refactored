import { haversineDistanceKm } from "@/features/busKiosk/utils/kioskRouteBuilder";
import { buildJourneyGeometry } from "@/features/routes/utils/journeyGeometry";
import { buildJourneyStops, type JourneyStop } from "@/features/routes/utils/journeyStops";
import { parseCoordinatePair } from "@/features/stops/utils/coordinates";
import type { IRoute } from "@/shared/types/route";
import type { IRouteStopRecord } from "@/shared/types/routeConfigV2";
import type { IStop } from "@/shared/types/stop";
import { parseViaNames } from "@/shared/utils/simulationUtils";

export interface ResolvedRouteMapData {
  route: IRoute;
  direction: "outbound" | "return";
  stops: JourneyStop[];
  geometry: ReturnType<typeof buildJourneyGeometry>;
  mappedCount: number;
  totalCount: number;
  missingStopNames: string[];
  estimatedKm: number;
}

type SavedStopLike = Partial<IRouteStopRecord> & {
  name?: string;
  texts?: { text?: { text?: string } };
};

function safeParseStopsArray(raw: unknown): SavedStopLike[] {
  if (Array.isArray(raw)) return raw as SavedStopLike[];
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SavedStopLike[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Resolves ordered stops and GPS coordinates for any V1 or V2 route, combining
 * route fields (`source`, `via`, `destination`), saved `route.stops` records,
 * and directory `IStop` Up/Down coordinates.
 */
export function resolveRouteMapData(
  route: IRoute,
  catalogStops: readonly Pick<
    IStop,
    "id" | "name" | "up_latitude" | "up_longitude" | "down_latitude" | "down_longitude"
  >[] = [],
  directionOverride?: "outbound" | "return"
): ResolvedRouteMapData {
  const direction: "outbound" | "return" =
    directionOverride ?? (route.return ? "return" : "outbound");
  const isReturn = direction === "return";

  const savedStops = safeParseStopsArray(route.stops);
  const byId = new Map<string, (typeof catalogStops)[number]>();
  const byName = new Map<string, (typeof catalogStops)[number]>();
  for (const stop of catalogStops) {
    byId.set(stop.id, stop);
    const norm = normalizeName(stop.name);
    if (!byName.has(norm)) byName.set(norm, stop);
  }

  const savedByName = new Map<string, SavedStopLike>();
  for (const item of savedStops) {
    if (!item || typeof item !== "object") continue;
    const rawName = item.stopName || item.name || item.texts?.text?.text || "";
    if (rawName.trim()) {
      savedByName.set(normalizeName(rawName), item);
    }
  }

  const waypoints = parseViaNames(route.via).map((name) => {
    const match = byName.get(normalizeName(name));
    return { id: match?.id || "", name: match?.name || name };
  });

  // When synthesizing the opposite direction dynamically from a base route without flipping
  // source/destination in DB, flip the travel sequence if requested direction differs from route.return.
  const shouldFlipEndpoints = directionOverride !== undefined && Boolean(route.return) !== isReturn;
  const sourceName = shouldFlipEndpoints ? route.destination || "" : route.source || "";
  const destName = shouldFlipEndpoints ? route.source || "" : route.destination || "";
  const orderedWaypoints = shouldFlipEndpoints ? [...waypoints].reverse() : waypoints;

  let resolvedStops: JourneyStop[] = [];
  if (sourceName.trim() || destName.trim()) {
    resolvedStops = buildJourneyStops({
      source: sourceName,
      destination: destName,
      waypoints: orderedWaypoints,
      catalog: catalogStops,
      isReturn,
    }).map((stop) => {
      if (stop.coordinates || shouldFlipEndpoints) return stop;
      const saved = savedByName.get(normalizeName(stop.name));
      const coords = saved ? parseCoordinatePair(saved.latitude, saved.longitude) : null;
      return coords ? { ...stop, coordinates: coords } : stop;
    });
  } else if (savedStops.length > 0) {
    resolvedStops = savedStops
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => {
        const name = item.stopName || item.name || item.texts?.text?.text || `Stop ${idx + 1}`;
        const catalogMatch =
          (item.stopId ? byId.get(item.stopId) : undefined) ?? byName.get(normalizeName(name));
        const catalogCoords = isReturn
          ? parseCoordinatePair(catalogMatch?.down_latitude, catalogMatch?.down_longitude)
          : parseCoordinatePair(catalogMatch?.up_latitude, catalogMatch?.up_longitude);
        const savedCoords = parseCoordinatePair(item.latitude, item.longitude);
        return {
          id: item.stopId || catalogMatch?.id,
          name,
          role: idx === 0 ? "Source" : idx === savedStops.length - 1 ? "Destination" : "Via",
          coordinates: shouldFlipEndpoints ? catalogCoords : catalogCoords ?? savedCoords,
        };
      });
  }

  const geometry = buildJourneyGeometry(resolvedStops);
  const missingStopNames = resolvedStops
    .filter((s) => !s.coordinates)
    .map((s) => s.name);

  let estimatedKm = 0;
  let prevCoord: { latitude: number; longitude: number } | null = null;
  for (const stop of resolvedStops) {
    if (!stop.coordinates) continue;
    if (prevCoord) {
      estimatedKm += haversineDistanceKm(
        prevCoord.latitude,
        prevCoord.longitude,
        stop.coordinates.latitude,
        stop.coordinates.longitude
      );
    }
    prevCoord = stop.coordinates;
  }

  return {
    route,
    direction,
    stops: resolvedStops,
    geometry,
    mappedCount: geometry.mappedCount,
    totalCount: resolvedStops.length,
    missingStopNames,
    estimatedKm: Math.round(estimatedKm * 100) / 100,
  };
}

/**
 * Finds a matching opposite-direction route in the same list (e.g. saved Return route
 * whose source <-> destination matches the selected route).
 */
export function findOppositeDirectionRoute(
  target: IRoute,
  candidates: readonly IRoute[]
): IRoute | null {
  const targetSource = normalizeName(target.source || "");
  const targetDest = normalizeName(target.destination || "");
  if (!targetSource || !targetDest) return null;

  return (
    candidates.find(
      (candidate) =>
        candidate.id !== target.id &&
        Boolean(candidate.return) !== Boolean(target.return) &&
        normalizeName(candidate.source || "") === targetDest &&
        normalizeName(candidate.destination || "") === targetSource
    ) ?? null
  );
}

export function buildStopsGeoJson(stops: readonly JourneyStop[]) {
  const coordinates = stops
    .filter((s) => s.coordinates !== null)
    .map((s) => [s.coordinates!.longitude, s.coordinates!.latitude]);

  return {
    type: "FeatureCollection" as const,
    features:
      coordinates.length >= 2
        ? [
            {
              type: "Feature" as const,
              properties: {},
              geometry: {
                type: "LineString" as const,
                coordinates,
              },
            },
          ]
        : [],
  };
}
