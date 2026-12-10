export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type StopDirection = "up" | "down";

export interface AddressSearchResult {
  id: string;
  label: string;
  coordinates: Coordinates;
}

export function isValidCoordinates(value: Coordinates): boolean {
  return (
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    value.longitude >= -180 &&
    value.longitude <= 180
  );
}

export function parseCoordinate(value?: string | number | null): number {
  if (typeof value === "number") return value;
  const input = value?.trim() ?? "";
  return /^-?(?:\d+\.?\d*|\.\d+)$/.test(input) ? Number(input) : Number.NaN;
}

/**
 * Parses a latitude/longitude pair from form strings or numbers.
 * Empty strings or non-numeric values return null (0 is treated as valid).
 */
export function parseCoordinatePair(
  latInput?: string | number | null,
  lonInput?: string | number | null
): Coordinates | null {
  const pair = { latitude: parseCoordinate(latInput), longitude: parseCoordinate(lonInput) };
  return isValidCoordinates(pair) ? pair : null;
}

export function formatCoordinate(value: number, precision = 6): string {
  return value.toFixed(precision);
}
