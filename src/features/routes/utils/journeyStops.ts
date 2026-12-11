import { parseCoordinatePair, type Coordinates } from "@/features/stops/utils/coordinates";
import type { IStop } from "@/shared/types/stop";

type CatalogStop = Pick<IStop, "id" | "name" |
  "up_latitude" | "up_longitude" | "down_latitude" | "down_longitude">;

export interface JourneyStop {
  id?: string;
  name: string;
  role: "Source" | "Via" | "Destination";
  coordinates: Coordinates | null;
}

export interface JourneyStopsInput {
  source: string;
  sourceId?: string;
  destination: string;
  destinationId?: string;
  waypoints: ReadonlyArray<{ id: string; name: string }>;
  catalog: readonly CatalogStop[];
  isReturn: boolean;
}

export function buildJourneyStops({ source, sourceId, destination, destinationId, waypoints, catalog, isReturn }: JourneyStopsInput): JourneyStop[] {
  const normalizeName = (name: string) => name.trim().toLowerCase();
  const byId = new Map<string, CatalogStop>();
  const byName = new Map<string, CatalogStop>();
  for (const stop of catalog) {
    const name = normalizeName(stop.name);
    byId.set(stop.id, stop);
    if (!byName.has(name)) byName.set(name, stop);
  }

  function resolve(name: string, role: JourneyStop["role"], id?: string): JourneyStop {
    const catalogStop = (id ? byId.get(id) : undefined) ?? byName.get(normalizeName(name));
    const coordinates = isReturn
      ? parseCoordinatePair(catalogStop?.down_latitude, catalogStop?.down_longitude)
      : parseCoordinatePair(catalogStop?.up_latitude, catalogStop?.up_longitude);
    return { ...(catalogStop?.id || id ? { id: catalogStop?.id || id } : {}), name, role, coordinates };
  }

  const stops = waypoints.filter(({ name }) => name.trim()).map(({ id, name }) => resolve(name, "Via", id));
  if (source.trim()) stops.unshift(resolve(source, "Source", sourceId));
  if (destination.trim()) stops.push(resolve(destination, "Destination", destinationId));
  return stops;
}
