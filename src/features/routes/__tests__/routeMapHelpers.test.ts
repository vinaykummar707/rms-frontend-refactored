import { describe, expect, it } from "vitest";
import type { IRoute } from "@/shared/types/route";
import type { IStop } from "@/shared/types/stop";
import {
  buildStopsGeoJson,
  findOppositeDirectionRoute,
  resolveRouteMapData,
} from "../utils/routeMapHelpers";

const catalogStops: Pick<
  IStop,
  "id" | "name" | "up_latitude" | "up_longitude" | "down_latitude" | "down_longitude"
>[] = [
  {
    id: "st-1",
    name: "Majestic",
    up_latitude: "12.9767",
    up_longitude: "77.5713",
    down_latitude: "12.9772",
    down_longitude: "77.5720",
  },
  {
    id: "st-2",
    name: "Corporation",
    up_latitude: "12.9660",
    up_longitude: "77.5870",
    down_latitude: "12.9655",
    down_longitude: "77.5865",
  },
  {
    id: "st-3",
    name: "Banashankari",
    up_latitude: "12.9255",
    up_longitude: "77.5468",
    down_latitude: null,
    down_longitude: null,
  },
];

const outboundRoute: IRoute = {
  id: "r-out",
  route_number: "500CA",
  source: "Majestic",
  destination: "Banashankari",
  separation: "-",
  via: "Corporation",
  route_number_1: "",
  route_number_2: "",
  is_split_route: false,
  front: [],
  side: [],
  rear: [],
  internal: [],
  stops: [],
  created_at: "2026-01-01T00:00:00Z",
  version: "2.0",
  return: false,
  created_by: "u1",
};

const returnRoute: IRoute = {
  ...outboundRoute,
  id: "r-ret",
  source: "Banashankari",
  destination: "Majestic",
  return: true,
};

describe("routeMapHelpers", () => {
  it("resolves Up vs Down direction coordinates and missing stop names cleanly", () => {
    const outData = resolveRouteMapData(outboundRoute, catalogStops, "outbound");
    expect(outData.mappedCount).toBe(3);
    expect(outData.missingStopNames).toEqual([]);
    expect(outData.stops.map((s) => s.name)).toEqual([
      "Majestic",
      "Corporation",
      "Banashankari",
    ]);
    expect(outData.stops[0].coordinates?.latitude).toBeCloseTo(12.9767, 4);
    expect(outData.estimatedKm).toBeGreaterThan(5);

    const geo = buildStopsGeoJson(outData.stops);
    expect(geo.features).toHaveLength(1);
    expect(geo.features[0].geometry.coordinates).toHaveLength(3);

    // Return override flips endpoints and checks Down coordinates
    const downData = resolveRouteMapData(outboundRoute, catalogStops, "return");
    expect(downData.stops.map((s) => s.name)).toEqual([
      "Banashankari",
      "Corporation",
      "Majestic",
    ]);
    expect(downData.missingStopNames).toEqual(["Banashankari"]);
    expect(downData.stops[2].coordinates?.latitude).toBeCloseTo(12.9772, 4);
  });

  it("matches opposite-direction twin route in route list", () => {
    const twin = findOppositeDirectionRoute(outboundRoute, [outboundRoute, returnRoute]);
    expect(twin?.id).toBe("r-ret");
  });
});
