import { describe, expect, it } from "vitest";
import { computePaddedGeofenceHull } from "../geofenceGeometry";

describe("computePaddedGeofenceHull", () => {
  it("returns null for empty or invalid coordinates", () => {
    expect(computePaddedGeofenceHull([])).toBeNull();
    expect(computePaddedGeofenceHull([{ lat: 0, lng: 0 }])).toBeNull();
  });

  it("falls back to a padded circle for 1 or 2 points", () => {
    const single = computePaddedGeofenceHull([{ lat: 17.44, lng: 78.38 }], 500);
    expect(single?.kind).toBe("circle");
    if (single?.kind === "circle") {
      expect(single.radiusMeters).toBe(500);
      expect(single.center.lat).toBeCloseTo(17.44, 5);
    }

    const pair = computePaddedGeofenceHull(
      [
        { lat: 17.44, lng: 78.38 },
        { lat: 17.45, lng: 78.38 },
      ],
      300
    );
    expect(pair?.kind).toBe("circle");
    if (pair?.kind === "circle") {
      expect(pair.radiusMeters).toBeGreaterThan(800);
    }
  });

  it("computes an expanded convex hull polygon for 3+ non-collinear points", () => {
    const shape = computePaddedGeofenceHull(
      [
        { lat: 17.4, lng: 78.3 },
        { lat: 17.4, lng: 78.4 },
        { lat: 17.5, lng: 78.4 },
        { lat: 17.5, lng: 78.3 },
        { lat: 17.45, lng: 78.35 }, // interior point should be excluded from hull
      ],
      400
    );

    expect(shape?.kind).toBe("polygon");
    if (shape?.kind === "polygon") {
      expect(shape.vertices).toHaveLength(4);
      // Verify outward padding expanded beyond the original 17.4..17.5 box
      const minLat = Math.min(...shape.vertices.map((v) => v.lat));
      const maxLat = Math.max(...shape.vertices.map((v) => v.lat));
      expect(minLat).toBeLessThan(17.4);
      expect(maxLat).toBeGreaterThan(17.5);
    }
  });
});
