import { describe, expect, it } from "vitest";
import { buildDepotTerritorySummaries } from "../utils/depotTerritory";

describe("buildDepotTerritorySummaries", () => {
  it("computes bus counts, route counts, stop coverage, and stop-based or route-fallback centroids", () => {
    const summaries = buildDepotTerritorySummaries({
      regions: [{ id: "reg-1", name: "Central" }],
      depots: [
        { id: "dep-1", name: "Majestic", region_id: "reg-1" },
        { id: "dep-2", name: "Peenya", region_id: "reg-1" },
        { id: "dep-3", name: "Empty Depot", region_id: "reg-1" },
      ],
      buses: [
        { id: "b1", depot_id: "dep-1", active: true },
        { id: "b2", depot_id: "dep-1", active: false },
        { id: "b3", depot_id: "dep-2", active: true },
      ],
      routes: [
        { id: "r1", depot_id: "dep-1", stops: "[]" },
        {
          id: "r2",
          depot_id: "dep-2",
          stops: JSON.stringify([
            { latitude: 13.02, longitude: 77.52 },
            { latitude: 13.04, longitude: 77.54 },
          ]),
        },
      ],
      stops: [
        {
          id: "s1",
          name: "Stop A",
          depot_id: "dep-1",
          up_latitude: "12.97",
          up_longitude: "77.57",
          down_latitude: null,
          down_longitude: null,
        },
        {
          id: "s2",
          name: "Stop B",
          depot_id: "dep-1",
          up_latitude: "12.99",
          up_longitude: "77.59",
          down_latitude: null,
          down_longitude: null,
        },
        {
          id: "s3",
          name: "Unmapped Stop",
          depot_id: "dep-1",
          up_latitude: null,
          up_longitude: null,
          down_latitude: null,
          down_longitude: null,
        },
      ],
    });

    const majestic = summaries.find((s) => s.depotId === "dep-1")!;
    expect(majestic.busCount).toBe(2);
    expect(majestic.activeBusCount).toBe(1);
    expect(majestic.routeCount).toBe(1);
    expect(majestic.stopCount).toBe(3);
    expect(majestic.mappedStopCount).toBe(2);
    expect(majestic.centroidSource).toBe("stops");
    expect(majestic.centroid?.lat).toBeCloseTo(12.98, 5);
    expect(majestic.centroid?.lng).toBeCloseTo(77.58, 5);

    const peenya = summaries.find((s) => s.depotId === "dep-2")!;
    expect(peenya.centroidSource).toBe("routes");
    expect(peenya.centroid?.lat).toBeCloseTo(13.03, 5);
    expect(peenya.centroid?.lng).toBeCloseTo(77.53, 5);

    const empty = summaries.find((s) => s.depotId === "dep-3")!;
    expect(empty.centroidSource).toBe("none");
    expect(empty.centroid).toBeNull();
  });
});
