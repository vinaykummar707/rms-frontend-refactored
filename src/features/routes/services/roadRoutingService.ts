import { decode } from "@googlemaps/polyline-codec";
import { z } from "zod";
import { env } from "@/config/env";

const ROUTES_ENDPOINT = "https://routes.googleapis.com/directions/v2:computeRoutes";
const FIELD_MASK = [
  "routes.distanceMeters",
  "routes.duration",
  "routes.legs.distanceMeters",
  "routes.legs.duration",
  "routes.legs.polyline.encodedPolyline",
  "routes.legs.steps.distanceMeters",
  "routes.legs.steps.staticDuration",
  "routes.legs.steps.polyline.encodedPolyline",
  "routes.legs.steps.navigationInstruction",
].join(",");

const polylineSchema = z.object({ encodedPolyline: z.string().min(1) });
const stepSchema = z.object({
  distanceMeters: z.number().nonnegative().optional(),
  staticDuration: z.string().optional(),
  polyline: polylineSchema.optional(),
  navigationInstruction: z.object({
    maneuver: z.string().optional(),
    instructions: z.string().optional(),
  }).optional(),
});
const legSchema = z.object({
  distanceMeters: z.number().nonnegative().optional(),
  duration: z.string().optional(),
  polyline: polylineSchema.optional(),
  steps: z.array(stepSchema).optional(),
});
const routeResponse = z.object({
  routes: z.array(z.object({
    distanceMeters: z.number().nonnegative().optional(),
    duration: z.string().optional(),
    legs: z.array(legSchema),
  })).optional(),
});

export const roadRoutingConfigured = Boolean(env.VITE_GOOGLE_MAPS_API_KEY);

export interface RouteManeuverStep {
  fromIndex: number;
  toIndex: number;
  distanceMeters: number;
  durationSeconds: number;
  instructionText: string;
  maneuverType: string;
  transitionInstruction?: string;
  postTransitionInstruction?: string;
}

export interface RoadRoute {
  lines: [number, number][][];
  distanceMeters: number;
  legMeters: number[];
  legSeconds?: number[];
  legSteps?: RouteManeuverStep[][];
}

/** Maps Routes API maneuver enums onto the names understood by `classifyManeuverKind`. */
const MANEUVER_TYPES: Record<string, string> = {
  DEPART: "Depart",
  STRAIGHT: "Straight",
  NAME_CHANGE: "Straight",
  TURN_SLIGHT_LEFT: "SlightLeft",
  TURN_SHARP_LEFT: "SharpLeft",
  TURN_LEFT: "Left",
  TURN_SLIGHT_RIGHT: "SlightRight",
  TURN_SHARP_RIGHT: "SharpRight",
  TURN_RIGHT: "Right",
  UTURN_LEFT: "Uturn",
  UTURN_RIGHT: "Uturn",
  FORK_LEFT: "SlightLeft",
  FORK_RIGHT: "SlightRight",
  RAMP_LEFT: "Ramp",
  RAMP_RIGHT: "Ramp",
  MERGE: "Merge",
  ROUNDABOUT_LEFT: "Roundabout",
  ROUNDABOUT_RIGHT: "Roundabout",
};

const parseSeconds = (duration?: string) => {
  const seconds = Number.parseFloat(duration ?? "");
  return Number.isFinite(seconds) ? seconds : undefined;
};

const decodeLine = (encoded: string): [number, number][] =>
  decode(encoded).map(([lat, lng]) => [lng, lat]);

function toWaypoint(pair: string, via: boolean) {
  const [latitude, longitude] = pair.split(",").map(Number);
  return { location: { latLng: { latitude, longitude } }, ...(via ? { via: true } : {}) };
}

/**
 * Builds a leg line from its step polylines so step vertex indices line up with the
 * returned geometry, falling back to the leg polyline when steps are unavailable.
 */
function buildLeg(leg: z.infer<typeof legSchema>) {
  const line: [number, number][] = [];
  const steps: RouteManeuverStep[] = [];
  let hasStepGeometry = Boolean(leg.steps?.length);

  for (const step of leg.steps ?? []) {
    if (!step.polyline) {
      hasStepGeometry = false;
      break;
    }
    const points = decodeLine(step.polyline.encodedPolyline);
    const previous = line.at(-1);
    const fromIndex = Math.max(0, line.length - 1);
    for (const [index, point] of points.entries()) {
      if (index === 0 && previous && previous[0] === point[0] && previous[1] === point[1]) continue;
      line.push(point);
    }
    const instruction = step.navigationInstruction;
    if (!instruction?.instructions) continue;
    steps.push({
      fromIndex,
      toIndex: Math.max(fromIndex, line.length - 1),
      distanceMeters: step.distanceMeters ?? 0,
      durationSeconds: parseSeconds(step.staticDuration) ?? 0,
      instructionText: instruction.instructions,
      maneuverType: MANEUVER_TYPES[instruction.maneuver ?? ""] ?? "Straight",
    });
  }

  if (hasStepGeometry && line.length > 1) return { line, steps };
  const encoded = leg.polyline?.encodedPolyline;
  return { line: encoded ? decodeLine(encoded) : [], steps: [] };
}

/**
 * Computes a drivable road route through ordered `lat,lng` waypoints joined by `|`.
 * Google Routes has no bus travel mode, so DRIVE is used. In `pass_through` mode the
 * intermediate waypoints shape the road without becoming a stop (`via`).
 */
export async function fetchRoadRoute(
  waypoints: string,
  signal: AbortSignal,
  waypointMode: "through_stop" | "pass_through" = "through_stop",
): Promise<RoadRoute> {
  const apiKey = env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) throw new Error("Set a Google Maps API key to calculate driving distances.");

  const pairs = waypoints.split("|");
  if (pairs.length < 2) throw new Error("At least two stops are needed to calculate a road route.");
  const via = waypointMode === "pass_through";

  let response: Response;
  try {
    response = await fetch(ROUTES_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify({
        origin: toWaypoint(pairs[0], false),
        destination: toWaypoint(pairs[pairs.length - 1], false),
        intermediates: pairs.slice(1, -1).map((pair) => toWaypoint(pair, via)),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
        units: "METRIC",
        languageCode: "en",
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error("Could not reach the road routing service. Try again in a moment.", { cause: error });
  }

  if (response.status === 429) throw new Error("The road routing limit was reached. Try again later.");
  if (response.status === 401 || response.status === 403) {
    throw new Error("Google denied the routing request. Check the API key, its restrictions, and that the Routes API is enabled.");
  }
  if (response.status === 400 || response.status === 404) {
    if (via) {
      throw new Error("No road route was found through the guide point. Try dragging it onto a drivable road.");
    }
    throw new Error("No road route was found through these stops. Check that the stop pins are near drivable roads.");
  }
  if (!response.ok) throw new Error("The road routing service is unavailable.");

  const parsed = routeResponse.safeParse(await response.json().catch(() => null));
  const route = parsed.success ? parsed.data.routes?.[0] : undefined;
  const expectedLegs = via ? 1 : pairs.length - 1;
  if (!route || route.legs.length !== expectedLegs) {
    throw new Error("The routing service did not return distances for all requested legs.");
  }

  const built = route.legs.map(buildLeg);
  const legMeters = route.legs.map((leg) => leg.distanceMeters);
  if (legMeters.some((meters) => meters === undefined) || built.some(({ line }) => line.length < 2)) {
    throw new Error("The routing service did not return a road shape for every leg.");
  }
  const meters = legMeters as number[];

  const seconds = route.legs.map((leg) => parseSeconds(leg.duration));
  const legSeconds = seconds.every((value) => value !== undefined) ? (seconds as number[]) : undefined;
  const legSteps = built.some(({ steps }) => steps.length > 0) ? built.map(({ steps }) => steps) : undefined;

  return {
    lines: built.map(({ line }) => line),
    legMeters: meters,
    distanceMeters: route.distanceMeters ?? meters.reduce((total, leg) => total + leg, 0),
    ...(legSeconds ? { legSeconds } : {}),
    ...(legSteps ? { legSteps } : {}),
  };
}
