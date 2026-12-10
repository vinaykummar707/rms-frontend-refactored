import type { Simulation } from "@/shared/types/routeConfigV2";
import type { JourneyStop } from "@/features/routes/utils/journeyStops";

export type KioskStopStatus =
  | "passed"
  | "current"
  | "arriving"
  | "next"
  | "upcoming";

export interface KioskStopPoint {
  id: string;
  name: string;
  role: "source" | "via" | "destination";
  order: number;
  latitude: number | null;
  longitude: number | null;
  audioFileUrl: string | null;
  audioFileName: string | null;
  languages: Array<{
    language: string;
    text: string;
  }>;
  /** Distance in km from the previous stop (0 for source). */
  segmentDistanceKm: number;
  /** Cumulative distance in km from source. */
  cumulativeDistanceKm: number;
  /** Whether distance was derived from GPS coordinates or fallback leg distance. */
  distanceSource: "gps" | "fallback";
}

export interface KioskParsedRoute {
  routeId: string;
  routeNumber: string;
  source: string;
  destination: string;
  via: string;
  stops: KioskStopPoint[];
  journeyStops: JourneyStop[];
  totalDistanceKm: number;
  hasCoordinates: boolean;
  sloganSlides: Simulation[];
}

export interface KioskVideoAd {
  id: string;
  title: string;
  fileName: string;
  /** Local File object before saving to Supabase */
  localFile?: File | null;
  /** Ephemeral blob URL for instant local preview */
  localPreviewUrl?: string | null;
  /** Supabase Storage path once saved */
  storagePath?: string | null;
  /** Supabase public URL once saved */
  publicUrl?: string | null;
  isSaved: boolean;
  active: boolean;
  displayOrder: number;
}

export interface KioskVideoAdRow {
  id: string;
  organization_id: string | null;
  route_id: string | null;
  title: string;
  file_name: string;
  storage_path: string;
  url: string;
  display_order: number;
  active: boolean;
  created_at: string;
}
