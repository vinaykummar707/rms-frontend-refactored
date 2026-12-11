import { describe, it, expect } from "vitest";
import {
  buildKioskRoute,
  haversineDistanceKm,
} from "../utils/kioskRouteBuilder";
import { computeKioskStopStatuses } from "../hooks/useKioskSimulation";
import { validateMp4File } from "../api/kioskAdsApi";
import type { IRoute } from "@/shared/types/route";
import type { IStopWithAudio } from "@/shared/types/stop";

const route: IRoute = {
  id: "r-1",
  route_number: "500D",
  source: "Hebbal",
  via: "KR Puram, Silk Board",
  destination: "Banashankari",
  separation: "-",
  route_number_1: "500D",
  route_number_2: "",
  is_split_route: false,
  front: [],
  side: [],
  rear: [],
  internal: [],
  stops: [],
  created_at: "2026-12-01T00:00:00Z",
  version: "v2",
  return: false,
  created_by: "u-1",
};

describe("Bus Kiosk Simulation helpers", () => {
  it("computes Haversine GPS distance accurately between coordinates", () => {
    // Bengaluru Majestic -> Electronic City (~18 km)
    const dist = haversineDistanceKm(12.9767, 77.5713, 12.8452, 77.6602);
    expect(dist).toBeGreaterThan(15);
    expect(dist).toBeLessThan(22);
  });

  it("builds ordered stops from route source, via, and destination when stops array is empty", () => {
    const parsed = buildKioskRoute(route, [], 3);
    expect(parsed.stops.map((s) => s.name)).toEqual([
      "Hebbal",
      "KR Puram",
      "Silk Board",
      "Banashankari",
    ]);
    expect(parsed.stops.map((s) => s.role)).toEqual([
      "source",
      "via",
      "via",
      "destination",
    ]);
    expect(parsed.totalDistanceKm).toBe(9);
  });

  it("uses saved V2 travel order and Down Route coordinates while retaining announcement audio", () => {
    const catalog: IStopWithAudio[] = ["Banashankari", "Sector-1", "Hebbal"].map((name, index) => ({
      id: `s-${index}`,
      name,
      organization_id: "org",
      depot_id: "depot",
      up_latitude: "12.95",
      up_longitude: "77.59",
      down_latitude: index === 1 ? null : "12.96",
      down_longitude: String(77.6 + index),
      created_at: route.created_at,
      active: true,
    }));
    const record = { stopId: "s-1", stopName: "Sector-1", audioFileUrl: "sector.mp3", latitude: 12.95, longitude: 77.59 };
    const parsed = buildKioskRoute({
      ...route,
      version: "2.0",
      source: "Banashankari",
      via: "Sector-1",
      destination: "Hebbal",
      return: true,
      stops: JSON.stringify([record, { stopId: "s-0", stopName: "Banashankari" }, { stopId: "s-2", stopName: "Hebbal" }]),
    }, catalog);

    expect(parsed.stops.map(({ name, role }) => [name, role])).toEqual([
      ["Banashankari", "source"], ["Sector-1", "via"], ["Hebbal", "destination"],
    ]);
    expect(parsed.journeyStops.map(({ coordinates }) => coordinates)).toEqual([
      { latitude: 12.96, longitude: 77.6 }, null, { latitude: 12.96, longitude: 79.6 },
    ]);
    expect(parsed.stops[1]).toMatchObject({ audioFileUrl: "sector.mp3", latitude: null, distanceSource: "fallback" });
  });

  it("computes live stop statuses including arriving threshold", () => {
    const cruising = computeKioskStopStatuses({
      stopsCount: 4,
      currentSegmentIndex: 0,
      isAtStop: false,
      isFinished: false,
      kmToNextStop: 1.8,
    });
    expect(cruising).toEqual(["passed", "next", "upcoming", "upcoming"]);

    const arriving = computeKioskStopStatuses({
      stopsCount: 4,
      currentSegmentIndex: 0,
      isAtStop: false,
      isFinished: false,
      kmToNextStop: 0.25,
    });
    expect(arriving).toEqual(["passed", "arriving", "upcoming", "upcoming"]);

    const atStop = computeKioskStopStatuses({
      stopsCount: 4,
      currentSegmentIndex: 1,
      isAtStop: true,
      isFinished: false,
      kmToNextStop: 2.5,
    });
    expect(atStop).toEqual(["passed", "current", "next", "upcoming"]);

    const customThreshold = computeKioskStopStatuses({
      stopsCount: 4,
      currentSegmentIndex: 0,
      isAtStop: false,
      isFinished: false,
      kmToNextStop: 0.45,
      arrivingThresholdKm: 0.5,
    });
    expect(customThreshold).toEqual(["passed", "arriving", "upcoming", "upcoming"]);
  });

  it("validates MP4 video files and rejects non-mp4 files", () => {
    const valid = new File(["dummy"], "promo.mp4", { type: "video/mp4" });
    expect(validateMp4File(valid)).toBeNull();

    const invalid = new File(["dummy"], "promo.avi", { type: "video/x-msvideo" });
    expect(validateMp4File(invalid)).toContain("not an MP4");
  });
});
