import type { RoadRoute, RouteManeuverStep } from "../services/roadRoutingService";
import { GeoBounds, GeoPoint } from "./geoMath";
import type { JourneyStop } from "./journeyStops";

// Origin + 10 intermediates + destination keeps each Routes API request within the
// 10-intermediate tier. Consecutive batches share the boundary stop.
export const MAX_WAYPOINTS_PER_REQUEST = 12;

interface RoadSection {
  firstStopIndex: number;
  waypoints: string;
}

export function buildJourneyGeometry(stops: readonly JourneyStop[]) {
  const bounds = new GeoBounds();
  const points = stops.map(({ coordinates }) => {
    if (!coordinates) return null;
    const point = new GeoPoint(coordinates.longitude, coordinates.latitude);
    bounds.extend(point);
    return point;
  });
  const mappedCount = points.filter(Boolean).length;
  const sections: RoadSection[] = [];
  let firstStopIndex = 0;
  let waypoints: string[] = [];

  function finishSection() {
    if (waypoints.length > 1) {
      sections.push({ firstStopIndex, waypoints: waypoints.join("|") });
    }
    waypoints = [];
  }

  points.forEach((point, index) => {
    if (!point) {
      finishSection();
      return;
    }
    if (waypoints.length === MAX_WAYPOINTS_PER_REQUEST) {
      finishSection();
      firstStopIndex = index - 1;
      const previous = points[index - 1]!;
      waypoints.push(`${previous.lat},${previous.lng}`);
    }
    if (waypoints.length === 0) firstStopIndex = index;
    waypoints.push(`${point.lat},${point.lng}`);
  });
  finishSection();

  const complete = mappedCount === stops.length &&
    stops[0]?.role === "Source" && stops.at(-1)?.role === "Destination";

  return { points, bounds, mappedCount, complete, sections };
}

export function assembleRoadJourney(
  { points, bounds, sections, complete }: ReturnType<typeof buildJourneyGeometry>,
  routes: ReadonlyMap<string, RoadRoute>,
  editedLegs: ReadonlyMap<number, RoadRoute | undefined> = new Map(),
) {
  const roadBounds = new GeoBounds();
  if (!bounds.isEmpty()) roadBounds.extend(bounds);
  const legLines: RoadRoute["lines"][] = points.map(() => []);
  const legs = Array<number | null>(points.length).fill(null);
  const legSeconds = Array<number | null>(points.length).fill(null);
  const legSteps: Array<RouteManeuverStep[] | null> = points.map(() => null);
  let providerTotal = 0;

  for (const { firstStopIndex, waypoints } of sections) {
    const route = routes.get(waypoints);
    if (!route) continue;
    providerTotal += route.distanceMeters;
    route.legMeters.forEach((distance, index) => {
      const stopIndex = firstStopIndex + index + 1;
      legs[stopIndex] = distance;
      legSeconds[stopIndex] = route.legSeconds?.[index] ?? null;
      legSteps[stopIndex] = route.legSteps?.[index] ?? null;
      legLines[stopIndex] = route.legMeters.length === 1 ? route.lines : route.lines.slice(index, index + 1);
    });
  }

  for (const [index, route] of editedLegs) {
    legs[index] = route?.distanceMeters ?? null;
    legSeconds[index] = route?.legSeconds?.[0] ?? null;
    legSteps[index] = route?.legSteps?.[0] ?? null;
    if (route) legLines[index] = route.lines;
  }

  const features = legLines.flatMap((lines, index) => {
    if (!lines.length) return [];
    for (const line of lines) {
      for (const position of line) roadBounds.extend(position);
    }
    return [{
      type: "Feature" as const,
      properties: { legIndex: index },
      geometry: { type: "MultiLineString" as const, coordinates: lines },
    }];
  });
  const totalMeters = complete && legs.slice(1).every((leg) => leg !== null)
    ? editedLegs.size > 0 ? legs.reduce<number>((total, leg) => total + (leg ?? 0), 0) : providerTotal
    : null;

  return {
    bounds: roadBounds,
    legs,
    legSeconds,
    legSteps,
    legLines,
    totalMeters,
    line: { type: "FeatureCollection" as const, features },
  };
}

export function getLegGuidePosition(
  lines: RoadRoute["lines"],
  from: GeoPoint,
  to: GeoPoint,
): GeoPoint {
  const line = lines[0];
  if (!line?.length) return new GeoPoint((from.lng + to.lng) / 2, (from.lat + to.lat) / 2);
  const index = Math.floor((line.length - 1) / 2);
  const [startLon, startLat] = line[index];
  const [endLon, endLat] = line[index + 1] ?? line[index];
  return new GeoPoint((startLon + endLon) / 2, (startLat + endLat) / 2);
}

export function measureJourneyLeg(lines: RoadRoute["lines"]) {
  let meters = 0;
  const segments = lines.flatMap((line) => line.slice(1).flatMap(([lng, lat], index) => {
    const from = new GeoPoint(...line[index]);
    const to = new GeoPoint(lng, lat);
    const length = from.distanceTo(to);
    if (length === 0) return [];
    meters += length;
    return [{ from, to, length, end: meters }];
  }));
  return { meters, segments };
}

export function positionAlongJourneyLeg(
  { meters, segments }: ReturnType<typeof measureJourneyLeg>,
  progress: number,
): GeoPoint | null {
  const target = Math.min(1, Math.max(0, progress)) * meters;
  const segment = segments.find(({ end }) => target <= end);
  if (!segment) return null;
  const { from, to, length, end } = segment;
  const fraction = (target - (end - length)) / length;
  return new GeoPoint(
    from.lng + (to.lng - from.lng) * fraction,
    from.lat + (to.lat - from.lat) * fraction,
  );
}
