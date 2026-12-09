import { describe, it, expect } from "vitest";
import {
  buildKioskRoute,
  haversineDistanceKm,
} from "../utils/kioskRouteBuilder";
import { computeKioskStopStatuses } from "../hooks/useKioskSimulation";
import { validateMp4File } from "../api/kioskAdsApi";
import type { IRoute } from "@/shared/types/route";

describe("Bus Kiosk Simulation helpers", () => {
  it("computes Haversine GPS distance accurately between coordinates", () => {
    // Bengaluru Majestic -> Electronic City (~18 km)
    const dist = haversineDistanceKm(12.9767, 77.5713, 12.8452, 77.6602);
    expect(dist).toBeGreaterThan(15);
    expect(dist).toBeLessThan(22);
  });

  it("builds ordered stops from route source, via, and destination when stops array is empty", () => {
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
  });

  it("validates MP4 video files and rejects non-mp4 files", () => {
    const valid = new File(["dummy"], "promo.mp4", { type: "video/mp4" });
    expect(validateMp4File(valid)).toBeNull();

    const invalid = new File(["dummy"], "promo.avi", { type: "video/x-msvideo" });
    expect(validateMp4File(invalid)).toContain("not an MP4");
  });
});
