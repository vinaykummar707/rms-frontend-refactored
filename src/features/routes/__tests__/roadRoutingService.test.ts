import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "@googlemaps/polyline-codec";

vi.mock("@/config/env", () => ({ env: { VITE_GOOGLE_MAPS_API_KEY: "test-routing-key" } }));

import { env } from "@/config/env";
import { fetchRoadRoute } from "../services/roadRoutingService";

const waypoints = "12.97,77.57|12.98,77.61|13,77.64";
const poly = (...points: [number, number][]) => ({ encodedPolyline: encode(points) });

const googleRoute = {
  distanceMeters: 10150,
  duration: "900s",
  legs: [
    {
      distanceMeters: 5300,
      duration: "480s",
      polyline: poly([12.97, 77.57], [12.98, 77.59], [12.98, 77.61]),
      steps: [
        {
          distanceMeters: 2600,
          staticDuration: "240s",
          polyline: poly([12.97, 77.57], [12.98, 77.59]),
          navigationInstruction: { maneuver: "DEPART", instructions: "Head east on MG Road" },
        },
        {
          distanceMeters: 2700,
          staticDuration: "240s",
          polyline: poly([12.98, 77.59], [12.98, 77.61]),
          navigationInstruction: { maneuver: "TURN_RIGHT", instructions: "Turn right onto Residency Road" },
        },
      ],
    },
    {
      distanceMeters: 4850,
      duration: "420s",
      polyline: poly([12.98, 77.61], [13, 77.64]),
    },
  ],
};

describe("Google Routes road routing", () => {
  beforeEach(() => {
    env.VITE_GOOGLE_MAPS_API_KEY = "test-routing-key";
  });

  afterEach(() => vi.restoreAllMocks());

  it("posts ordered stops as DRIVE waypoints and decodes road geometry, distances and durations", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ routes: [googleRoute] }));
    const result = await fetchRoadRoute(waypoints, new AbortController().signal);
    const [url, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(String(url)).toBe("https://routes.googleapis.com/directions/v2:computeRoutes");
    expect((init?.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("test-routing-key");
    expect(body.travelMode).toBe("DRIVE");
    expect(body.origin.location.latLng).toEqual({ latitude: 12.97, longitude: 77.57 });
    expect(body.destination.location.latLng).toEqual({ latitude: 13, longitude: 77.64 });
    expect(body.intermediates).toEqual([{ location: { latLng: { latitude: 12.98, longitude: 77.61 } } }]);
    expect(result.legMeters).toEqual([5300, 4850]);
    expect(result.legSeconds).toEqual([480, 420]);
    expect(result.distanceMeters).toBe(10150);
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0][0]).toEqual([77.57, 12.97]);
    expect(result.lines[1].at(-1)).toEqual([77.64, 13]);
  });

  it("converts navigation instructions to maneuver steps indexed into the leg line", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ routes: [googleRoute] }));
    const result = await fetchRoadRoute(waypoints, new AbortController().signal);
    expect(result.lines[0]).toHaveLength(3);
    expect(result.legSteps?.[0]).toEqual([
      {
        fromIndex: 0,
        toIndex: 1,
        distanceMeters: 2600,
        durationSeconds: 240,
        instructionText: "Head east on MG Road",
        maneuverType: "Depart",
      },
      {
        fromIndex: 1,
        toIndex: 2,
        distanceMeters: 2700,
        durationSeconds: 240,
        instructionText: "Turn right onto Residency Road",
        maneuverType: "Right",
      },
    ]);
    expect(result.legSteps?.[1]).toEqual([]);
  });

  it("discards a response with missing legs", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ routes: [{ ...googleRoute, legs: [googleRoute.legs[0]] }] }));
    await expect(fetchRoadRoute(waypoints, new AbortController().signal)).rejects.toThrow(/all requested legs/);
  });

  it("marks guide points as via waypoints and returns one leg for the original segment", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      routes: [{
        distanceMeters: 6200,
        legs: [{ distanceMeters: 6200, polyline: googleRoute.legs[0].polyline }],
      }],
    }));
    const result = await fetchRoadRoute(waypoints, new AbortController().signal, "pass_through");
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.intermediates).toEqual([{ location: { latLng: { latitude: 12.98, longitude: 77.61 } }, via: true }]);
    expect(result.legMeters).toEqual([6200]);
    expect(result.lines).toHaveLength(1);
  });

  it("does not request routing with a missing key", async () => {
    env.VITE_GOOGLE_MAPS_API_KEY = "";
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await expect(fetchRoadRoute(waypoints, new AbortController().signal)).rejects.toThrow(/Google Maps API key/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, /No road route/],
    [403, /Check the API key/],
    [429, /routing limit/],
  ] as const)("reports a useful error for HTTP %s", async (status, message) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status }));
    await expect(fetchRoadRoute(waypoints, new AbortController().signal)).rejects.toThrow(message);
  });
});
