import type { IRoute } from "@/shared/types/route";
import type { IRouteStopRecord, Simulation } from "@/shared/types/routeConfigV2";
import type { IStopWithAudio } from "@/shared/types/stop";
import type { KioskParsedRoute, KioskStopPoint } from "../types/kiosk.types";

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function parseCoord(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) && val !== 0 ? val : null;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n !== 0 ? n : null;
  }
  return null;
}

/**
 * Computes great-circle distance in kilometers between two GPS points.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

function safeParseJsonArray<T = any>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeStopName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function getDirectoryStopAudioUrl(stop?: IStopWithAudio): {
  url: string | null;
  fileName: string | null;
} {
  if (!stop?.stop_audios) return { url: null, fileName: null };
  const audio = Array.isArray(stop.stop_audios)
    ? stop.stop_audios[0]
    : stop.stop_audios;
  return {
    url: audio?.url || null,
    fileName: audio?.file_name || null,
  };
}

/**
 * Parses an IRoute (including stops, source, via, destination, and internal slogans)
 * into an ordered Bus Kiosk route with distances and GPS coordinates.
 */
export function buildKioskRoute(
  route: IRoute,
  directoryStops: IStopWithAudio[] = [],
  fallbackLegKm = 2.5
): KioskParsedRoute {
  const rawStops = safeParseJsonArray<any>(route.stops);
  const internalSlides = safeParseJsonArray<Simulation>(route.internal);

  const byId = new Map<string, IStopWithAudio>();
  const byName = new Map<string, IStopWithAudio>();
  for (const ds of directoryStops) {
    if (ds.id) byId.set(ds.id, ds);
    if (ds.name) byName.set(normalizeStopName(ds.name), ds);
  }

  const draftStops: Array<Omit<KioskStopPoint, "role" | "order" | "segmentDistanceKm" | "cumulativeDistanceKm" | "distanceSource">> = [];

  for (let i = 0; i < rawStops.length; i++) {
    const item = rawStops[i];
    // Handle V2 IRouteStopRecord
    if (item && typeof item === "object" && (item.stopId || item.stopName)) {
      const rec = item as IRouteStopRecord;
      const dirMatch =
        (rec.stopId ? byId.get(rec.stopId) : undefined) ||
        (rec.stopName ? byName.get(normalizeStopName(rec.stopName)) : undefined);
      const dirAudio = getDirectoryStopAudioUrl(dirMatch);
      const lat = parseCoord(rec.latitude) ?? parseCoord(dirMatch?.up_latitude);
      const lng = parseCoord(rec.longitude) ?? parseCoord(dirMatch?.up_longitude);

      draftStops.push({
        id: rec.stopId || `stop-${i}`,
        name: rec.stopName || dirMatch?.name || `Stop ${i + 1}`,
        latitude: lat,
        longitude: lng,
        audioFileUrl: rec.audioFileUrl || dirAudio.url,
        audioFileName: rec.audioFileName || dirAudio.fileName,
        languages: Array.isArray(rec.languages)
          ? rec.languages.map((l) => ({
              language: l.language,
              text: l.translitaratedtext || rec.stopName,
            }))
          : [],
      });
    } else if (item && typeof item === "object" && (item.name || item.texts)) {
      // Handle legacy StopRouteConfig
      const name = item.name || item.texts?.text?.text || `Stop ${i + 1}`;
      const dirMatch = byName.get(normalizeStopName(name));
      const dirAudio = getDirectoryStopAudioUrl(dirMatch);
      draftStops.push({
        id: dirMatch?.id || `legacy-stop-${i}`,
        name,
        latitude: parseCoord(item.latitude) ?? parseCoord(dirMatch?.up_latitude),
        longitude: parseCoord(item.longitude) ?? parseCoord(dirMatch?.up_longitude),
        audioFileUrl: item.audioFileUrl || dirAudio.url,
        audioFileName: item.audioFileName || dirAudio.fileName,
        languages: [],
      });
    }
  }

  // Fallback: synthesize Source -> Via -> Destination when route.stops is empty
  if (draftStops.length === 0) {
    const tokens: string[] = [];
    if (route.source?.trim()) tokens.push(route.source.trim());
    if (route.via?.trim()) {
      const viaParts = route.via
        .split(/[,|>/\-]+/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const vp of viaParts) {
        if (!tokens.some((t) => normalizeStopName(t) === normalizeStopName(vp))) {
          tokens.push(vp);
        }
      }
    }
    if (
      route.destination?.trim() &&
      !tokens.some((t) => normalizeStopName(t) === normalizeStopName(route.destination))
    ) {
      tokens.push(route.destination.trim());
    }

    tokens.forEach((name, idx) => {
      const dirMatch = byName.get(normalizeStopName(name));
      const dirAudio = getDirectoryStopAudioUrl(dirMatch);
      draftStops.push({
        id: dirMatch?.id || `synthesized-stop-${idx}`,
        name,
        latitude: parseCoord(dirMatch?.up_latitude),
        longitude: parseCoord(dirMatch?.up_longitude),
        audioFileUrl: dirAudio.url,
        audioFileName: dirAudio.fileName,
        languages: [],
      });
    });
  }

  // Assign roles & distances
  let cumulative = 0;
  let coordsCount = 0;
  const stops: KioskStopPoint[] = draftStops.map((d, idx) => {
    const role: KioskStopPoint["role"] =
      idx === 0
        ? "source"
        : idx === draftStops.length - 1
          ? "destination"
          : "via";

    if (isValidCoord(d.latitude, d.longitude)) {
      coordsCount += 1;
    }

    let segmentDistanceKm = 0;
    let distanceSource: "gps" | "fallback" = "fallback";

    if (idx > 0) {
      const prev = draftStops[idx - 1];
      if (
        typeof prev.latitude === "number" &&
        typeof prev.longitude === "number" &&
        typeof d.latitude === "number" &&
        typeof d.longitude === "number" &&
        isValidCoord(prev.latitude, prev.longitude) &&
        isValidCoord(d.latitude, d.longitude)
      ) {
        const computed = haversineDistanceKm(
          prev.latitude,
          prev.longitude,
          d.latitude,
          d.longitude
        );
        segmentDistanceKm = computed > 0.05 ? computed : fallbackLegKm;
        distanceSource = computed > 0.05 ? "gps" : "fallback";
      } else {
        segmentDistanceKm = fallbackLegKm;
        distanceSource = "fallback";
      }
    }

    cumulative = Math.round((cumulative + segmentDistanceKm) * 100) / 100;

    return {
      ...d,
      role,
      order: idx,
      segmentDistanceKm,
      cumulativeDistanceKm: cumulative,
      distanceSource,
    };
  });

  const sloganSlides = internalSlides.filter(
    (s) => s && s.type === "slogan" && Boolean(s.audioFileUrl)
  );

  return {
    routeId: route.id,
    routeNumber: route.route_number || "ROUTE",
    source: route.source || stops[0]?.name || "",
    destination: route.destination || stops[stops.length - 1]?.name || "",
    via: route.via || "",
    stops,
    totalDistanceKm: cumulative,
    hasCoordinates: coordsCount >= 2,
    sloganSlides,
  };
}
