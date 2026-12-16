import { describe, expect, it } from "vitest";
import { GeoPoint } from "../utils/geoMath";
import {
  buildLegNavigationSteps,
  computeBearingDegrees,
  computeNavigationSnapshot,
  formatNavDistance,
  formatNavDuration,
  sampleJourneyLegWithSplit,
  smoothBearingDegrees,
} from "../utils/turnByTurnNavigation";
import type { JourneyStop } from "../utils/journeyStops";
import type { RouteManeuverStep } from "../services/roadRoutingService";

const stops: JourneyStop[] = [
  { name: "Majestic", role: "Source", coordinates: { latitude: 12.97, longitude: 77.57 } },
  { name: "MG Road", role: "Via", coordinates: { latitude: 12.975, longitude: 77.60 } },
  { name: "Indiranagar", role: "Destination", coordinates: { latitude: 12.98, longitude: 77.64 } },
];

describe("Turn-by-turn navigation utilities", () => {
  it("computes compass bearings and interpolates across the 360/0 boundary", () => {
    const north = computeBearingDegrees(new GeoPoint(77.57, 12.97), new GeoPoint(77.57, 12.98));
    const east = computeBearingDegrees(new GeoPoint(77.57, 12.97), new GeoPoint(77.58, 12.97));
    expect(north).toBeCloseTo(0, 0);
    expect(east).toBeCloseTo(90, 0);

    const wrapped = smoothBearingDegrees(355, 5, 0.5);
    expect(wrapped).toBeCloseTo(0, 1);
  });

  it("formats navigation distances and durations readably", () => {
    expect(formatNavDistance(10)).toBe("Now");
    expect(formatNavDistance(84)).toBe("80 m");
    expect(formatNavDistance(420)).toBe("400 m");
    expect(formatNavDistance(1660)).toBe("1.7 km");
    expect(formatNavDuration(30)).toBe("< 1 min");
    expect(formatNavDuration(240)).toBe("4 min");
    expect(formatNavDuration(4500)).toBe("1 hr 15 min");
  });

  it("splits a road leg at progress into traveled and remaining coordinates with heading", () => {
    const legLines: [number, number][][] = [[[77.57, 12.97], [77.57, 12.98], [77.58, 12.98]]];
    const sampled = sampleJourneyLegWithSplit(legLines, 0.25);
    expect(sampled).not.toBeNull();
    expect(sampled!.bearing).toBeCloseTo(0, 0);
    expect(sampled!.traveledCoordinates[0]?.length).toBeGreaterThanOrEqual(2);
    expect(sampled!.remainingCoordinates[0]?.length).toBeGreaterThanOrEqual(2);
  });

  it("synthesizes geometric turn steps when Geoapify step details are absent", () => {
    // Head straight north for ~1.1km, then turn sharp right (east) for ~1.1km
    const lines: [number, number][][] = [[[77.57, 12.97], [77.57, 12.98], [77.58, 12.98]]];
    const steps = buildLegNavigationSteps({
      legIndex: 1,
      lines,
      rawSteps: null,
      stopFromName: "Majestic",
      stopToName: "MG Road",
    });

    expect(steps.map((s) => s.maneuverKind)).toEqual(["depart", "right", "arrive"]);
    expect(steps[1]!.instructionText).toBe("Turn right");
    expect(steps[2]!.instructionText).toBe("Arrive at MG Road");
  });

  it("tracks upcoming maneuver countdown, then-chip, and voice cues from Geoapify steps", () => {
    const leg1Lines: [number, number][][] = [[[77.57, 12.97], [77.57, 12.975], [77.58, 12.975]]];
    const leg2Lines: [number, number][][] = [[[77.58, 12.975], [77.64, 12.98]]];
    const rawLeg1Steps: RouteManeuverStep[] = [
      {
        fromIndex: 0,
        toIndex: 1,
        distanceMeters: 556,
        durationSeconds: 60,
        instructionText: "Head north on Kempegowda Rd.",
        maneuverType: "StartAt",
      },
      {
        fromIndex: 1,
        toIndex: 2,
        distanceMeters: 1084,
        durationSeconds: 90,
        instructionText: "Turn right onto MG Road.",
        maneuverType: "Right",
      },
    ];

    const earlySnapshot = computeNavigationSnapshot({
      stops,
      legLines: [[], leg1Lines, leg2Lines],
      legMeters: [null, 1640, 6500],
      legSeconds: [null, 150, 540],
      legSteps: [null, rawLeg1Steps, null],
      currentStopIndex: 0,
      segmentProgress: 0.25,
      speedKmh: 40,
    });

    expect(earlySnapshot).not.toBeNull();
    expect(earlySnapshot!.primaryManeuver.instructionText).toBe("Turn right onto MG Road.");
    expect(earlySnapshot!.primaryManeuver.maneuverKind).toBe("right");
    expect(earlySnapshot!.thenManeuver?.maneuverKind).toBe("arrive");
    expect(earlySnapshot!.metersToNextManeuver).toBeGreaterThan(100);
    expect(earlySnapshot!.metersToNextManeuver).toBeLessThan(200);
    expect(earlySnapshot!.voiceCue?.key).toContain(":approach");
    expect(earlySnapshot!.totalRemainingMeters).toBeGreaterThan(7000);
  });
});
