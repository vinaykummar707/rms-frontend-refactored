import { z } from "zod";

export const pasDistanceBucketSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  min_distance_m: z.number().int().nonnegative(),
  max_distance_m: z.number().int().positive().nullable(),
  current_m: z.number().int().nonnegative(),
  next_m: z.number().int().nonnegative(),
  arriving_m: z.number().int().nonnegative(),
});

export const pasAnnouncementDistancesSchema = z.object({
  version: z.literal(1),
  unit: z.literal("meters"),
  buckets: z.array(pasDistanceBucketSchema).min(1),
});

export type PasDistanceBucket = z.infer<typeof pasDistanceBucketSchema>;
export type PasAnnouncementDistancesConfig = z.infer<typeof pasAnnouncementDistancesSchema>;

export const DEFAULT_PAS_ANNOUNCEMENT_DISTANCES: PasAnnouncementDistancesConfig = {
  version: 1,
  unit: "meters",
  buckets: [
    {
      id: "lte_500m",
      label: "<= 500 m",
      min_distance_m: 0,
      max_distance_m: 500,
      current_m: 0,
      next_m: 100,
      arriving_m: 150,
    },
    {
      id: "501m_to_1km",
      label: "501 m - 1 km",
      min_distance_m: 501,
      max_distance_m: 1000,
      current_m: 0,
      next_m: 200,
      arriving_m: 300,
    },
    {
      id: "1km_to_2km",
      label: "1 km - 2 km",
      min_distance_m: 1001,
      max_distance_m: 2000,
      current_m: 0,
      next_m: 300,
      arriving_m: 500,
    },
    {
      id: "2km_to_5km",
      label: "2 km - 5 km",
      min_distance_m: 2001,
      max_distance_m: 5000,
      current_m: 0,
      next_m: 500,
      arriving_m: 750,
    },
    {
      id: "5km_to_10km",
      label: "5 km - 10 km",
      min_distance_m: 5001,
      max_distance_m: 10000,
      current_m: 0,
      next_m: 750,
      arriving_m: 1000,
    },
    {
      id: "gt_10km",
      label: "> 10 km",
      min_distance_m: 10001,
      max_distance_m: null,
      current_m: 0,
      next_m: 1000,
      arriving_m: 1500,
    },
  ],
};

function parseUnknownConfig(raw: unknown): unknown {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  return raw;
}

/** Returns true when raw contains a valid non-empty PAS announcement distance configuration. */
export function hasValidPasAnnouncementDistances(raw: unknown): boolean {
  const parsed = pasAnnouncementDistancesSchema.safeParse(parseUnknownConfig(raw));
  return parsed.success && parsed.data.buckets.length > 0;
}

/** Parses and validates raw config, falling back to DEFAULT_PAS_ANNOUNCEMENT_DISTANCES when absent/invalid. */
export function normalizePasAnnouncementDistances(raw: unknown): PasAnnouncementDistancesConfig {
  const parsed = pasAnnouncementDistancesSchema.safeParse(parseUnknownConfig(raw));
  if (parsed.success) return parsed.data;
  return {
    ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
    buckets: DEFAULT_PAS_ANNOUNCEMENT_DISTANCES.buckets.map((b) => ({ ...b })),
  };
}

/** Resolves the matching distance bucket for an inter-stop leg distance in meters. */
export function resolvePasBucketForLegMeters(
  config: PasAnnouncementDistancesConfig,
  legMeters: number,
): PasDistanceBucket {
  const safeMeters = Math.max(0, Math.round(legMeters));
  const match = config.buckets.find(
    (b) => safeMeters >= b.min_distance_m && (b.max_distance_m === null || safeMeters <= b.max_distance_m),
  );
  return match ?? config.buckets[config.buckets.length - 1]!;
}
