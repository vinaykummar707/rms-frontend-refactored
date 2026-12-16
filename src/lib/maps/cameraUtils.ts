export interface CameraTarget {
  center?: google.maps.LatLngLiteral;
  zoom?: number;
  heading?: number;
  tilt?: number;
}

export interface FitBoundsOptions {
  padding?: number | google.maps.Padding;
  maxZoom?: number;
  /** Zoom used when the bounds collapse to a single point. Defaults to `maxZoom`. */
  singlePointZoom?: number;
}

const tweens = new WeakMap<google.maps.Map, number>();

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function shortestHeading(from: number, to: number) {
  return from + ((((to - from) % 360) + 540) % 360) - 180;
}

export function cancelCameraAnimation(map: google.maps.Map) {
  const frame = tweens.get(map);
  if (frame !== undefined) cancelAnimationFrame(frame);
  tweens.delete(map);
}

/**
 * Animates center, zoom, heading and tilt together. Google Maps has no single animated
 * `easeTo`, so this tweens `moveCamera()` frame by frame. `durationMs <= 0` jumps instantly.
 */
export function animateCamera(map: google.maps.Map, target: CameraTarget, durationMs = 500) {
  if (!map || typeof map.moveCamera !== "function") return;
  cancelCameraAnimation(map);
  if (durationMs <= 0) {
    try {
      map.moveCamera(target);
    } catch {
      // Ignore camera errors when the map fails quota or initialization.
    }
    return;
  }

  const start = {
    center: map.getCenter?.()?.toJSON(),
    zoom: map.getZoom?.() ?? undefined,
    heading: map.getHeading?.() ?? 0,
    tilt: map.getTilt?.() ?? 0,
  };
  const begin = performance.now();

  const step = (now: number) => {
    const t = Math.min(1, (now - begin) / durationMs);
    const eased = easeInOut(t);
    try {
      map.moveCamera({
        ...(target.center && start.center
          ? {
            center: {
              lat: lerp(start.center.lat, target.center.lat, eased),
              lng: lerp(start.center.lng, target.center.lng, eased),
            },
          }
          : {}),
        ...(target.zoom !== undefined && start.zoom !== undefined
          ? { zoom: lerp(start.zoom, target.zoom, eased) }
          : {}),
        ...(target.heading !== undefined
          ? { heading: lerp(start.heading, shortestHeading(start.heading, target.heading), eased) }
          : {}),
        ...(target.tilt !== undefined ? { tilt: lerp(start.tilt, target.tilt, eased) } : {}),
      });
    } catch {
      cancelCameraAnimation(map);
      return;
    }
    if (t < 1) tweens.set(map, requestAnimationFrame(step));
    else tweens.delete(map);
  };
  tweens.set(map, requestAnimationFrame(step));
}

/** Smoothly moves to a point, replacing MapLibre's `flyTo`. */
export function flyToPoint(
  map: google.maps.Map,
  center: google.maps.LatLngLiteral,
  zoom?: number,
  durationMs = 600,
) {
  animateCamera(map, { center, ...(zoom !== undefined ? { zoom } : {}) }, durationMs);
}

/** Fits bounds with padding and a zoom ceiling, replacing MapLibre's `fitBounds({ maxZoom })`. */
export function fitMapBounds(
  map: google.maps.Map,
  bounds: google.maps.LatLngBoundsLiteral,
  { padding = 48, maxZoom, singlePointZoom }: FitBoundsOptions = {},
) {
  if (!map || typeof map.fitBounds !== "function") return;
  cancelCameraAnimation(map);
  const isPoint = bounds.north === bounds.south && bounds.east === bounds.west;
  if (isPoint) {
    flyToPoint(
      map,
      { lat: bounds.north, lng: bounds.east },
      singlePointZoom ?? maxZoom ?? map.getZoom?.() ?? undefined,
      500,
    );
    return;
  }
  try {
    map.fitBounds(bounds, padding);
    if (maxZoom === undefined || typeof google === "undefined" || !google.maps?.event?.addListenerOnce) return;
    google.maps.event.addListenerOnce(map, "idle", () => {
      if ((map.getZoom?.() ?? 0) > maxZoom) map.setZoom(maxZoom);
    });
  } catch {
    // Ignore camera errors when the map is unavailable.
  }
}
