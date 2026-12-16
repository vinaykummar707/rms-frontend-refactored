import { env } from "@/config/env";
import type { Coordinates } from "./coordinates";

export const STOP_THUMBNAIL_SIZE = { width: 164, height: 68 } as const;

export function isStaticMapConfigured(): boolean {
  return Boolean(env.VITE_GOOGLE_MAPS_API_KEY);
}

/** Maps Static API URL for a stop thumbnail. The browser loads it lazily as an `<img>`. */
export function buildStaticMapUrl(
  { latitude, longitude }: Coordinates,
  { width, height } = STOP_THUMBNAIL_SIZE,
): string | null {
  const key = env.VITE_GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const params = new URLSearchParams({
    center: `${latitude.toFixed(6)},${longitude.toFixed(6)}`,
    zoom: "16",
    size: `${width}x${height}`,
    scale: "2",
    maptype: "roadmap",
    key,
  });
  return `https://maps.googleapis.com/maps/api/staticmap?${params}`;
}
