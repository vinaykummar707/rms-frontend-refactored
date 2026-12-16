import { describe, expect, it } from "vitest";
import { assembleRoadJourney, buildJourneyGeometry, MAX_WAYPOINTS_PER_REQUEST, measureJourneyLeg, positionAlongJourneyLeg } from "@/features/routes/utils/journeyGeometry";
import { buildJourneyStops } from "@/features/routes/utils/journeyStops";
import { getJourneyLegKeys, setJourneyPathPoint } from "@/features/routes/utils/journeyPathEdits";

const catalog = [
  {
    id: "start", name: "Origin",
    up_latitude: "0", up_longitude: "0",
    down_latitude: "0.1", down_longitude: "0",
  },
  {
    id: "via", name: "Catalog name",
    up_latitude: "0", up_longitude: "1",
    down_latitude: "0.1", down_longitude: "1",
  },
  {
    id: "end", name: "Terminus",
    up_latitude: "0", up_longitude: "2",
    down_latitude: "0.1", down_longitude: "2",
  },
];

describe("Journey Flow map", () => {
  it("positions the simulated bus along road bends and skips gaps between line parts", () => {
    const road = measureJourneyLeg([[[0, 0], [0, 0], [0, 1], [1, 1]], [[2, 1], [3, 1]]]);
    const alongFirstStreet = positionAlongJourneyLeg(road, 0.2);
    expect(alongFirstStreet?.lng).toBe(0);
    expect(alongFirstStreet?.lat).toBeCloseTo(0.6);
    const alongLastStreet = positionAlongJourneyLeg(road, 0.8);
    expect(alongLastStreet?.lng).toBeCloseTo(2.4);
    expect(alongLastStreet?.lat).toBe(1);
    const end = positionAlongJourneyLeg(road, 1);
    expect([end?.lng, end?.lat]).toEqual([3, 1]);
    expect(positionAlongJourneyLeg(measureJourneyLeg([]), 0.5)).toBeNull();
  });

  it("uses depot stop IDs for waypoints and names for endpoints, in route order", () => {
    const stops = buildJourneyStops({
      source: " origin ", destination: "Terminus",
      waypoints: [{ id: "via", name: "Waypoint" }], catalog, isReturn: false,
    });
    expect(stops.map((stop) => stop.role)).toEqual(["Source", "Via", "Destination"]);
    expect(stops[1].name).toBe("Waypoint");
    expect(stops[0].coordinates).toEqual({ latitude: 0, longitude: 0 });
    const geometry = buildJourneyGeometry(stops);
    expect(geometry.mappedCount).toBe(3);
    expect(geometry.sections).toEqual([{ firstStopIndex: 0, waypoints: "0,0|0,1|0,2" }]);
    const roads = assembleRoadJourney(geometry, new Map([["0,0|0,1|0,2", {
      lines: [[[0, 0], [0.5, 0.4], [1, 0]], [[1, 0], [1.5, 0.8], [2, 0]]],
      legMeters: [125000, 154000],
      distanceMeters: 279000,
    }]]));
    expect(roads.legLines[1][0]).toContainEqual([0.5, 0.4]);
    expect(roads.legs).toEqual([null, 125000, 154000]);
    expect(roads.totalMeters).toBe(279000);
    expect(roads.bounds.getNorth()).toBe(0.8);
  });

  it("uses Down Route coordinate pairs when the route is a return trip", () => {
    const stops = buildJourneyStops({
      source: "Terminus", destination: "Origin",
      waypoints: [{ id: "manual", name: "catalog name" }], catalog, isReturn: true,
    });
    expect(stops.map(({ coordinates }) => coordinates)).toEqual([
      { latitude: 0.1, longitude: 2 },
      { latitude: 0.1, longitude: 1 },
      { latitude: 0.1, longitude: 0 },
    ]);
  });

  it("leaves gaps for missing coordinates and suppresses an incomplete total", () => {
    const stops = buildJourneyStops({
      source: "Origin", destination: "Terminus",
      waypoints: [{ id: "missing", name: "Unmapped stop" }, { id: "via", name: "Waypoint" }],
      catalog, isReturn: false,
    });
    expect(stops[1].coordinates).toBeNull();
    const geometry = buildJourneyGeometry(stops);
    expect(geometry.sections).toEqual([{ firstStopIndex: 2, waypoints: "0,1|0,2" }]);
    const routes = new Map([["0,1|0,2", {
      lines: [[[1, 0], [2, 0]]] as [number, number][][],
      legMeters: [123000],
      distanceMeters: 123000,
    }]]);
    const roads = assembleRoadJourney(geometry, routes);
    expect(roads.line.features.map((feature) => feature.geometry.coordinates)).toEqual([[[[1, 0], [2, 0]]]]);
    expect(roads.legs).toEqual([null, null, null, 123000]);
    expect(roads.totalMeters).toBeNull();
    expect(assembleRoadJourney(buildJourneyGeometry(stops.slice(2)), routes).totalMeters).toBeNull();
  });

  it("does not mix outbound and return values into one coordinate pair", () => {
    const stops = buildJourneyStops({
      source: "Origin", destination: "Terminus", waypoints: [], isReturn: true,
      catalog: [{ ...catalog[0], down_longitude: "" }, catalog[2]],
    });
    expect(stops[0].coordinates).toBeNull();
    expect(buildJourneyGeometry(stops).mappedCount).toBe(1);
  });

  it("shares batch boundary stops and reports a total only after every section is routed", () => {
    const stops = Array.from({ length: 42 }, (_, index) => ({
      name: `Stop ${index}`,
      role: index === 0 ? "Source" as const : index === 41 ? "Destination" as const : "Via" as const,
      coordinates: { latitude: 0, longitude: index },
    }));
    const geometry = buildJourneyGeometry(stops);
    expect(geometry.sections.map((section) => section.firstStopIndex)).toEqual([0, 11, 22, 33]);
    expect(geometry.sections[0].waypoints.split("|")).toHaveLength(MAX_WAYPOINTS_PER_REQUEST);
    expect(geometry.sections[0].waypoints.split("|").at(-1)).toBe("0,11");
    expect(geometry.sections[1].waypoints.split("|")[0]).toBe("0,11");
    expect(geometry.sections[3].waypoints).toBe("0,33|0,34|0,35|0,36|0,37|0,38|0,39|0,40|0,41");
    const routes = new Map(geometry.sections.map(({ waypoints }, index) => {
      const legs = waypoints.split("|").length - 1;
      const start = index * 11;
      return [waypoints, {
        lines: Array.from({ length: legs }, (_, leg) => [[start + leg, 0], [start + leg + 1, 0]] as [number, number][]),
        legMeters: Array<number>(legs).fill(1000),
        distanceMeters: legs * 1000,
      }];
    }));
    const partial = new Map(routes);
    partial.delete(geometry.sections[3].waypoints);
    expect(assembleRoadJourney(geometry, partial).totalMeters).toBeNull();
    const roads = assembleRoadJourney(geometry, routes);
    expect(roads.legs.slice(1)).toEqual(Array<number>(41).fill(1000));
    expect(roads.totalMeters).toBe(41000);
  });

  it("replaces only the edited leg and withholds a total while its new route is unavailable", () => {
    const stops = buildJourneyStops({
      source: "Origin", destination: "Terminus",
      waypoints: [{ id: "via", name: "Waypoint" }], catalog, isReturn: false,
    });
    const geometry = buildJourneyGeometry(stops);
    const routes = new Map([["0,0|0,1|0,2", {
      lines: [[[0, 0], [1, 0]], [[1, 0], [2, 0]]] as [number, number][][],
      legMeters: [110000, 120000],
      distanceMeters: 230000,
    }]]);
    const pending = assembleRoadJourney(geometry, routes, new Map([[1, undefined]]));
    expect(pending.legs).toEqual([null, null, 120000]);
    expect(pending.totalMeters).toBeNull();
    const updated = assembleRoadJourney(geometry, routes, new Map([[1, {
      lines: [[[0, 0], [0.5, 0.2], [1, 0]]],
      legMeters: [140000],
      distanceMeters: 140000,
    }]]));
    expect(updated.legLines[1]).toEqual([[[0, 0], [0.5, 0.2], [1, 0]]]);
    expect(updated.legLines[2]).toEqual([[[1, 0], [2, 0]]]);
    expect(updated.legs).toEqual([null, 140000, 120000]);
    expect(updated.totalMeters).toBe(260000);
    expect(assembleRoadJourney(geometry, routes).totalMeters).toBe(230000);
  });

  it("scopes path points to the ordered adjacent stops, route, and direction", () => {
    const stops = buildJourneyStops({
      source: "Origin", destination: "Terminus",
      waypoints: [{ id: "via", name: "Waypoint" }], catalog, isReturn: false,
    });
    const leg = getJourneyLegKeys(stops, false, "route-1")[1]!;
    const point = { latitude: 0.5, longitude: 0.2 };
    const edits = setJourneyPathPoint({}, leg, point);
    expect(edits[leg]).toEqual(point);
    expect(getJourneyLegKeys(stops, true, "route-1")).not.toContain(leg);
    expect(getJourneyLegKeys(stops, false, "route-2")).not.toContain(leg);
    expect(getJourneyLegKeys([stops[0], stops[2], stops[1]], false, "route-1")).not.toContain(leg);
    expect(setJourneyPathPoint(edits, leg, null)).toEqual({});
  });
});
