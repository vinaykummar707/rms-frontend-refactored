const EARTH_RADIUS_METERS = 6371008.8;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export type GeoPosition = [lng: number, lat: number];

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

/** Dependency-free geographic point so route math does not depend on a map SDK. */
export class GeoPoint {
  readonly lng: number;
  readonly lat: number;

  constructor(lng: number, lat: number) {
    this.lng = lng;
    this.lat = lat;
  }

  /** Haversine great-circle distance in meters. */
  distanceTo(other: GeoPoint): number {
    const dLat = toRadians(other.lat - this.lat);
    const dLng = toRadians(other.lng - this.lng);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRadians(this.lat)) * Math.cos(toRadians(other.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  toLiteral(): LatLngLiteral {
    return { lat: this.lat, lng: this.lng };
  }
}

type PointLike = GeoPoint | LatLngLiteral | readonly [number, number];

function toPoint(point: PointLike): GeoPoint {
  if (point instanceof GeoPoint) return point;
  if (Array.isArray(point)) return new GeoPoint(point[0], point[1]);
  const literal = point as LatLngLiteral;
  return new GeoPoint(literal.lng, literal.lat);
}

/** Mutable bounding box. Tuple inputs are `[lng, lat]`. */
export class GeoBounds {
  private north = -Infinity;
  private south = Infinity;
  private east = -Infinity;
  private west = Infinity;

  extend(point: PointLike | GeoBounds): this {
    if (point instanceof GeoBounds) {
      if (!point.isEmpty()) {
        this.extend([point.west, point.south]);
        this.extend([point.east, point.north]);
      }
      return this;
    }
    const { lng, lat } = toPoint(point);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return this;
    this.north = Math.max(this.north, lat);
    this.south = Math.min(this.south, lat);
    this.east = Math.max(this.east, lng);
    this.west = Math.min(this.west, lng);
    return this;
  }

  isEmpty(): boolean {
    return this.north < this.south || this.east < this.west;
  }

  getNorth() { return this.north; }
  getSouth() { return this.south; }
  getEast() { return this.east; }
  getWest() { return this.west; }

  getCenter(): GeoPoint {
    return new GeoPoint((this.east + this.west) / 2, (this.north + this.south) / 2);
  }

  toLiteral(): { north: number; south: number; east: number; west: number } {
    return { north: this.north, south: this.south, east: this.east, west: this.west };
  }
}

export function toLatLng(position: readonly [number, number]): LatLngLiteral {
  return { lat: position[1], lng: position[0] };
}
