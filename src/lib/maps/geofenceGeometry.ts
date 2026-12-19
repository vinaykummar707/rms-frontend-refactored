export interface GeoLatLng {
  lat: number;
  lng: number;
}

export type GeofenceShape =
  | {
      kind: "polygon";
      vertices: GeoLatLng[];
      centroid: GeoLatLng;
    }
  | {
      kind: "circle";
      center: GeoLatLng;
      radiusMeters: number;
      centroid: GeoLatLng;
    };

function haversineMeters(a: GeoLatLng, b: GeoLatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function cross(o: GeoLatLng, a: GeoLatLng, b: GeoLatLng): number {
  return (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
}

function dedupePoints(points: readonly GeoLatLng[]): GeoLatLng[] {
  const seen = new Set<string>();
  const out: GeoLatLng[] = [];
  for (const pt of points) {
    if (
      !Number.isFinite(pt.lat) ||
      !Number.isFinite(pt.lng) ||
      (pt.lat === 0 && pt.lng === 0)
    ) {
      continue;
    }
    const key = `${pt.lat.toFixed(5)},${pt.lng.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ lat: pt.lat, lng: pt.lng });
  }
  return out;
}

function computeCentroid(points: readonly GeoLatLng[]): GeoLatLng {
  let latSum = 0;
  let lngSum = 0;
  for (const p of points) {
    latSum += p.lat;
    lngSum += p.lng;
  }
  return { lat: latSum / points.length, lng: lngSum / points.length };
}

/**
 * Computes an auto-generated padded convex hull polygon (or fallback circle when
 * fewer than 3 non-collinear points exist) around a set of stops/locations.
 */
export function computePaddedGeofenceHull(
  rawPoints: readonly GeoLatLng[],
  paddingMeters = 450
): GeofenceShape | null {
  const points = dedupePoints(rawPoints);
  if (points.length === 0) return null;

  const centroid = computeCentroid(points);

  if (points.length < 3) {
    const maxDist = points.reduce(
      (max, pt) => Math.max(max, haversineMeters(centroid, pt)),
      0
    );
    return {
      kind: "circle",
      center: centroid,
      radiusMeters: Math.round(Math.max(paddingMeters, maxDist + paddingMeters)),
      centroid,
    };
  }

  // Andrew's monotone chain convex hull
  const sorted = [...points].sort((a, b) =>
    a.lng === b.lng ? a.lat - b.lat : a.lng - b.lng
  );

  const lower: GeoLatLng[] = [];
  for (const p of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: GeoLatLng[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  const hull = [...lower, ...upper];

  // Fallback to circle if all points were collinear
  if (hull.length < 3) {
    const maxDist = points.reduce(
      (max, pt) => Math.max(max, haversineMeters(centroid, pt)),
      0
    );
    return {
      kind: "circle",
      center: centroid,
      radiusMeters: Math.round(Math.max(paddingMeters, maxDist + paddingMeters)),
      centroid,
    };
  }

  const hullCentroid = computeCentroid(hull);
  const metersPerDegLat = 111320;
  const metersPerDegLng = Math.max(
    1,
    111320 * Math.cos((hullCentroid.lat * Math.PI) / 180)
  );

  // Expand each hull vertex outward from the centroid by paddingMeters
  const padded = hull.map((vertex) => {
    const dyM = (vertex.lat - hullCentroid.lat) * metersPerDegLat;
    const dxM = (vertex.lng - hullCentroid.lng) * metersPerDegLng;
    const dist = Math.hypot(dxM, dyM);
    if (dist < 1) return vertex;
    const scale = (dist + paddingMeters) / dist;
    return {
      lat: hullCentroid.lat + (dyM * scale) / metersPerDegLat,
      lng: hullCentroid.lng + (dxM * scale) / metersPerDegLng,
    };
  });

  return {
    kind: "polygon",
    vertices: padded,
    centroid: hullCentroid,
  };
}
