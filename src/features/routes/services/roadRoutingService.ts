import { z } from "zod";
import { env } from "@/config/env";

const position = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
]);
const line = z.array(position).min(2);
const stepInstructionSchema = z.object({
  text: z.string().min(1),
  type: z.string().optional(),
  transition_instruction: z.string().optional(),
  post_transition_instruction: z.string().optional(),
});
const stepSchema = z.object({
  from_index: z.number().int().nonnegative(),
  to_index: z.number().int().nonnegative(),
  distance: z.number().nonnegative(),
  time: z.number().nonnegative().optional(),
  instruction: stepInstructionSchema.optional(),
});
const routeResponse = z.object({
  features: z.array(z.object({
    geometry: z.discriminatedUnion("type", [
      z.object({ type: z.literal("LineString"), coordinates: line }),
      z.object({ type: z.literal("MultiLineString"), coordinates: z.array(line).min(1) }),
    ]),
    properties: z.object({
      distance: z.number().nonnegative(),
      time: z.number().nonnegative().optional(),
      legs: z.array(z.object({
        distance: z.number().nonnegative(),
        time: z.number().nonnegative().optional(),
        steps: z.array(stepSchema).optional(),
      })),
    }),
  })),
});

export const roadRoutingConfigured = Boolean(env.VITE_GEOAPIFY_API_KEY);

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

export async function fetchBusRoute(
  waypoints: string,
  signal: AbortSignal,
  waypointMode: "through_stop" | "pass_through" = "through_stop",
): Promise<RoadRoute> {
  const apiKey = env.VITE_GEOAPIFY_API_KEY;
  if (!apiKey) throw new Error("Set a Geoapify API key to calculate driving distances.");

  const params = new URLSearchParams({
    waypoints,
    mode: "bus",
    intermediate_waypoint_mode: waypointMode,
    details: "instruction_details",
    format: "geojson",
    units: "metric",
    apiKey,
  });

  let response: Response;
  try {
    response = await fetch(`https://api.geoapify.com/v1/routing?${params}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error("Could not reach the road routing service. Try again in a moment.", { cause: error });
  }

  if (response.status === 429) throw new Error("The road routing limit was reached. Try again later.");
  if (response.status === 401 || response.status === 403) {
    throw new Error("Geoapify denied the routing request. Check the API key and its permissions.");
  }
  if (response.status === 400 || response.status === 404) {
    if (waypointMode === "pass_through") {
      throw new Error("No bus route was found through the guide point. Try dragging it onto a bus-accessible road.");
    }
    throw new Error("No bus route was found through these stops. Check that the stop pins are near bus-accessible roads.");
  }
  if (!response.ok) throw new Error("The road routing service is unavailable.");

  const parsed = routeResponse.safeParse(await response.json().catch(() => null));
  const feature = parsed.success ? parsed.data.features[0] : undefined;
  const legMeters = feature?.properties.legs.map((leg) => leg.distance);
  const expectedLegs = waypointMode === "pass_through" ? 1 : waypoints.split("|").length - 1;
  if (!feature || !legMeters || legMeters.length !== expectedLegs) {
    throw new Error("The routing service did not return distances for all requested legs.");
  }
  const lines = feature.geometry.type === "LineString" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  if (expectedLegs > 1 && lines.length !== expectedLegs) {
    throw new Error("The routing service did not return a road shape for every leg.");
  }

  const rawLegs = feature.properties.legs;
  const hasLegSeconds = rawLegs.every((leg) => typeof leg.time === "number");
  const legSeconds = hasLegSeconds ? rawLegs.map((leg) => leg.time ?? 0) : undefined;
  const hasLegSteps = rawLegs.some((leg) => Array.isArray(leg.steps) && leg.steps.length > 0);
  const legSteps: RouteManeuverStep[][] | undefined = hasLegSteps
    ? rawLegs.map((leg) =>
      (leg.steps ?? []).flatMap((step) => {
        if (!step.instruction?.text) return [];
        return [{
          fromIndex: step.from_index,
          toIndex: step.to_index,
          distanceMeters: step.distance,
          durationSeconds: step.time ?? 0,
          instructionText: step.instruction.text,
          maneuverType: step.instruction.type ?? "Straight",
          transitionInstruction: step.instruction.transition_instruction,
          postTransitionInstruction: step.instruction.post_transition_instruction,
        }];
      }))
    : undefined;

  return {
    lines,
    legMeters,
    distanceMeters: feature.properties.distance,
    ...(legSeconds ? { legSeconds } : {}),
    ...(legSteps ? { legSteps } : {}),
  };
}
