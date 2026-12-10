import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/config/env", () => ({ env: { VITE_GEOAPIFY_API_KEY: "test-routing-key" } }));

import { env } from "@/config/env";
import { fetchBusRoute } from "../services/roadRoutingService";

const waypoints = "12.97,77.57|12.98,77.61|13,77.64";
const feature = {
  geometry: {
    type: "MultiLineString",
    coordinates: [[[77.57, 12.97], [77.59, 12.98], [77.61, 12.98]], [[77.61, 12.98], [77.64, 13]]],
  },
  properties: { distance: 10150, legs: [{ distance: 5300 }, { distance: 4850 }] },
};

describe("Geoapify bus routing", () => {
  beforeEach(() => {
    env.VITE_GEOAPIFY_API_KEY = "test-routing-key";
  });

  afterEach(() => vi.restoreAllMocks());

  it("routes the ordered stop coordinates and uses returned road geometry and distances", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ features: [feature] }));
    const result = await fetchBusRoute(waypoints, new AbortController().signal);
    const [url] = fetchMock.mock.calls[0];
    const params = new URL(String(url)).searchParams;
    expect(params.get("waypoints")).toBe(waypoints);
    expect(params.get("mode")).toBe("bus");
    expect(params.get("intermediate_waypoint_mode")).toBe("through_stop");
    expect(params.get("units")).toBe("metric");
    expect(result).toEqual({
      lines: feature.geometry.coordinates,
      legMeters: [5300, 4850],
      distanceMeters: 10150,
    });
  });

  it("discards a response with missing leg distances", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      features: [{ ...feature, properties: { ...feature.properties, legs: [{ distance: 5300 }] } }],
    }));
    await expect(fetchBusRoute(waypoints, new AbortController().signal)).rejects.toThrow(/all requested legs/);
  });

  it("uses a guide point as a pass-through and returns one distance for the original leg", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      features: [{
        geometry: { type: "LineString", coordinates: feature.geometry.coordinates[0] },
        properties: { distance: 6200, legs: [{ distance: 6200 }] },
      }],
    }));
    const result = await fetchBusRoute(waypoints, new AbortController().signal, "pass_through");
    const [url] = fetchMock.mock.calls[0];
    const params = new URL(String(url)).searchParams;
    expect(params.get("waypoints")).toBe(waypoints);
    expect(params.get("intermediate_waypoint_mode")).toBe("pass_through");
    expect(result.legMeters).toEqual([6200]);
  });

  it("does not request routing with a missing key", async () => {
    env.VITE_GEOAPIFY_API_KEY = "";
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await expect(fetchBusRoute(waypoints, new AbortController().signal)).rejects.toThrow(/Geoapify API key/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, /No bus route/],
    [403, /Check the API key/],
    [429, /routing limit/],
  ] as const)("reports a useful error for HTTP %s", async (status, message) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status }));
    await expect(fetchBusRoute(waypoints, new AbortController().signal)).rejects.toThrow(message);
  });

  it("requests instruction_details and parses turn-by-turn steps and leg durations", async () => {
    const detailedFeature = {
      geometry: feature.geometry,
      properties: {
        distance: 10150,
        time: 900,
        legs: [
          {
            distance: 5300,
            time: 480,
            steps: [
              {
                from_index: 0,
                to_index: 1,
                distance: 2600,
                time: 240,
                instruction: { text: "Drive east on MG Road.", type: "StartAt" },
              },
              {
                from_index: 1,
                to_index: 2,
                distance: 2700,
                time: 240,
                instruction: { text: "Turn right onto Residency Road.", type: "Right" },
              },
            ],
          },
          {
            distance: 4850,
            time: 420,
            steps: [
              {
                from_index: 0,
                to_index: 1,
                distance: 4850,
                time: 420,
                instruction: { text: "Continue straight to terminus.", type: "Straight" },
              },
            ],
          },
        ],
      },
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ features: [detailedFeature] }));
    const result = await fetchBusRoute(waypoints, new AbortController().signal);
    const [url] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).searchParams.get("details")).toBe("instruction_details");
    expect(result.legSeconds).toEqual([480, 420]);
    expect(result.legSteps?.[0]).toEqual([
      {
        fromIndex: 0,
        toIndex: 1,
        distanceMeters: 2600,
        durationSeconds: 240,
        instructionText: "Drive east on MG Road.",
        maneuverType: "StartAt",
        transitionInstruction: undefined,
        postTransitionInstruction: undefined,
      },
      {
        fromIndex: 1,
        toIndex: 2,
        distanceMeters: 2700,
        durationSeconds: 240,
        instructionText: "Turn right onto Residency Road.",
        maneuverType: "Right",
        transitionInstruction: undefined,
        postTransitionInstruction: undefined,
      },
    ]);
  });
});
