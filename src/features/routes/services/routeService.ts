import { supabase } from "@/integrations/supabase/client";
import { getJourneyMessageErrors, withoutJourneyMessages } from "@/shared/utils/journeyMessages";
import { checkActiveDuplicate } from "@/shared/hooks/useCrud";
import { convertV2ToV1 } from "@/shared/utils/routeConfigMapper";
import {
  exportRoutesInBatches,
  getExportErrorMessage,
  discardZipSaveTarget,
  pickZipSaveTarget,
  writeZipToDirectoryOrFallback,
} from "@/shared/utils/fileSystemExport";
import { savePendingExport } from "@/features/wifiTransfer/services/wifiExportStorage";
import { fillMissingSlideBitmaps } from "@/features/bitmap/services/bitmapService";
import { getFallbackFontFamily } from "@/shared/utils/getFontFileByLanguage";
import {
  reverseSlidesForReturnRoute,
  type RouteFieldValues,
} from "@/shared/utils/simulationUtils";
import { env } from "@/config/env";
import axios from "axios";
import type { IRoute, IRouteCreate } from "@/shared/types/route";
import {
  BOARD_KEYS,
  type IRouteStopRecord,
  type Simulation,
} from "@/shared/types/routeConfigV2";
import {
  hasValidPasAnnouncementDistances,
  normalizePasAnnouncementDistances,
  type PasAnnouncementDistancesConfig,
} from "../utils/pasAnnouncementDistances";
import { fetchPasAnnouncementDistancesConfig } from "@/core/access/accessService";
import { useAuthStore } from "@/core/auth/authStore";

export async function checkRouteNumberDuplicate(
  routeNumber: string,
  depotId: string,
  excludeId?: string
): Promise<boolean> {
  return checkActiveDuplicate(
    "routes",
    "route_number",
    routeNumber,
    { depot_id: depotId },
    excludeId
  );
}

export interface CreateReturnRouteOptions {
  getFontFamily?: (language: string, zoneKey: string, fontHeight?: number) => string;
  onBitmapWarning?: (failedCount: number) => void;
}

/**
 * Creates a Return route from an existing route:
 * - Swaps source and destination
 * - Reverses via waypoints and the stops array
 * - Appends "R" or "-R" to the route number
 * - Reverses route-type simulations across front, side, rear, and internal boards
 *   and regenerates bitmaps for updated zones
 * - Sets return: true
 */
export async function createReturnRoute(
  routeId: string,
  routeNumberSuffix: string = "R",
  userId?: string,
  options?: CreateReturnRouteOptions
): Promise<IRoute> {
  const { data: originalRoute, error: fetchError } = await supabase
    .from("routes")
    .select("*")
    .eq("id", routeId)
    .single();

  if (fetchError || !originalRoute) {
    throw new Error(`Failed to fetch original route: ${fetchError?.message || "Route not found"}`);
  }

  const { id: _, ...routeWithoutId } = originalRoute;

  // 1. Reverse stops
  let parsedStops: IRouteStopRecord[] = [];
  let reversedStops = originalRoute.stops;
  if (originalRoute.stops) {
    try {
      const parsed =
        typeof originalRoute.stops === "string"
          ? JSON.parse(originalRoute.stops)
          : originalRoute.stops;
      if (Array.isArray(parsed)) {
        parsedStops = parsed;
        const reversed = [...parsed].reverse();
        reversedStops =
          typeof originalRoute.stops === "string"
            ? JSON.stringify(reversed)
            : reversed;
      }
    } catch (err) {
      console.error("Error reversing stops for return route:", err);
    }
  }

  // 1b. Reverse via waypoints
  let reversedVia = originalRoute.via || "";
  if (originalRoute.via && typeof originalRoute.via === "string") {
    const isArrow = originalRoute.via.includes(" -> ");
    const isHyphen = originalRoute.via.includes(" - ");
    const isComma = originalRoute.via.includes(",");
    let separator = ", ";
    let splitter: RegExp | string = /[,;-]/;

    if (isArrow) {
      separator = " -> ";
      splitter = " -> ";
    } else if (isHyphen) {
      separator = " - ";
      splitter = " - ";
    } else if (isComma) {
      separator = ", ";
      splitter = ",";
    }

    const viaParts = originalRoute.via
      .split(splitter)
      .map((s: string) => s.trim())
      .filter(Boolean);

    if (viaParts.length > 1) {
      reversedVia = viaParts.reverse().join(separator);
    }
  }

  // 2. Format return route number
  const suffix = routeNumberSuffix === "(Return)" ? "R" : routeNumberSuffix;
  const newRouteNumber = originalRoute.route_number?.endsWith("R")
    ? `${originalRoute.route_number}-R`
    : `${originalRoute.route_number}${suffix}`;

  const newSource = originalRoute.destination || originalRoute.source;
  const newDestination = originalRoute.source || originalRoute.destination;

  // 3. Reverse V2 signboard slides across front, rear, side (Side A), side_b (Side B), and internal and regenerate bitmaps
  const prevFields: RouteFieldValues = {
    routeNumber: originalRoute.route_number || "",
    routeNumber1: originalRoute.route_number_1 || "",
    routeNumber2: originalRoute.route_number_2 || "",
    source: originalRoute.source || "",
    destination: originalRoute.destination || "",
    via: originalRoute.via || "",
    separation: originalRoute.separation || "-",
  };
  const nextFields: RouteFieldValues = {
    ...prevFields,
    routeNumber: newRouteNumber,
    source: newSource || "",
    destination: newDestination || "",
    via: reversedVia,
  };

  const getFontFamily =
    options?.getFontFamily ?? ((lang: string) => getFallbackFontFamily(lang));
  const isSplitRoute = Boolean(originalRoute.is_split_route);

  const boardResults = await Promise.all(
    BOARD_KEYS.map(async (board) => {
      const rawBoard = originalRoute[board];
      const parsedBoard = parseRouteSignboardField(rawBoard);
      if (!Array.isArray(parsedBoard)) {
        return { board, value: rawBoard, failed: 0 };
      }

      const { slides: reversedSlides } = reverseSlidesForReturnRoute(
        parsedBoard as Simulation[],
        prevFields,
        nextFields,
        parsedStops
      );

      const { slides: filledSlides, failed } = await fillMissingSlideBitmaps(
        reversedSlides,
        {
          isSplitRoute,
          getFontFamily,
        }
      );

      return {
        board,
        value: typeof rawBoard === "string" ? JSON.stringify(filledSlides) : filledSlides,
        failed,
      };
    })
  );

  const updatedBoards = boardResults.reduce<Record<string, any>>((acc, item) => {
    acc[item.board] = item.value;
    return acc;
  }, {});
  const totalFailedBitmaps = boardResults.reduce((sum, item) => sum + item.failed, 0);
  if (totalFailedBitmaps > 0) {
    options?.onBitmapWarning?.(totalFailedBitmaps);
  }

  // 4. Swap source and destination in legacy V1 config if present
  let swappedConfig = originalRoute.config;
  if (originalRoute.config) {
    try {
      let configStr =
        typeof originalRoute.config === "string"
          ? originalRoute.config
          : JSON.stringify(originalRoute.config);
      const oldSrc = (originalRoute.source || "").trim();
      const oldDest = (originalRoute.destination || "").trim();
      if (oldSrc && oldDest && oldSrc !== oldDest) {
        const PLACEHOLDER = "___TMP_SWAP_SRC_DEST___";
        configStr = configStr
          .split(oldSrc)
          .join(PLACEHOLDER)
          .split(oldDest)
          .join(oldSrc)
          .split(PLACEHOLDER)
          .join(oldDest);
      }
      if (originalRoute.via && reversedVia && originalRoute.via !== reversedVia) {
        const oldViaEsc = JSON.stringify(originalRoute.via).slice(1, -1);
        const newViaEsc = JSON.stringify(reversedVia).slice(1, -1);
        configStr = configStr.split(oldViaEsc).join(newViaEsc);
      }
      swappedConfig =
        typeof originalRoute.config === "string"
          ? configStr
          : JSON.parse(configStr);
    } catch (err) {
      console.error("Error swapping source/destination in return route config:", err);
    }
  }

  const payload: IRouteCreate = {
    ...routeWithoutId,
    source: newSource,
    destination: newDestination,
    via: reversedVia,
    stops: reversedStops,
    front: updatedBoards.front,
    rear: updatedBoards.rear,
    side: updatedBoards.side,
    ...("side_b" in originalRoute ? { side_b: updatedBoards.side_b } : {}),
    internal: updatedBoards.internal,
    config: swappedConfig,
    route_number: newRouteNumber,
    created_at: new Date().toISOString(),
    return: true,
    created_by: userId || originalRoute.created_by || "",
  };

  const { data: createdRoute, error: insertError } = await supabase
    .from("routes")
    .insert(payload)
    .select()
    .single();

  if (insertError || !createdRoute) {
    throw new Error(`Failed to create return route: ${insertError?.message || "Unknown error"}`);
  }

  return createdRoute as IRoute;
}

/**
 * Duplicates a route with duplicate route number collision resolution
 */
export async function duplicateRoute(
  routeId: string,
  routeNumberSuffix: string = "D",
  userId?: string
): Promise<IRoute> {
  const { data: originalRoute, error: fetchError } = await supabase
    .from("routes")
    .select("*")
    .eq("id", routeId)
    .single();

  if (fetchError || !originalRoute) {
    throw new Error(`Failed to fetch route to duplicate: ${fetchError?.message || "Route not found"}`);
  }

  const { id: _, ...routeWithoutId } = originalRoute;
  const baseNumber = (originalRoute.route_number || "").trim();
  const suffix = routeNumberSuffix === " (Copy)" ? "D" : routeNumberSuffix || "D";
  let candidateNumber = `${baseNumber}${suffix}`;

  if (originalRoute.depot_id) {
    const { data: existing } = await supabase
      .from("routes")
      .select("id")
      .eq("depot_id", originalRoute.depot_id)
      .ilike("route_number", candidateNumber)
      .maybeSingle();

    if (existing) {
      candidateNumber = `${baseNumber}${suffix}1`;
    }
  } else {
    const creatorId = userId || originalRoute.created_by || "";
    let q = supabase
      .from("routes")
      .select("id")
      .is("depot_id", null)
      .ilike("route_number", candidateNumber);

    if (creatorId) {
      q = q.eq("created_by", creatorId);
    }

    const { data: existing } = await q.maybeSingle();
    if (existing) {
      candidateNumber = `${baseNumber}${suffix}1`;
    }
  }

  const payload: IRouteCreate = {
    ...routeWithoutId,
    route_number: candidateNumber,
    created_at: new Date().toISOString(),
    created_by: userId || originalRoute.created_by || "",
  };

  const { data: createdRoute, error: insertError } = await supabase
    .from("routes")
    .insert(payload)
    .select()
    .single();

  if (insertError || !createdRoute) {
    throw new Error(`Failed to duplicate route: ${insertError?.message || "Unknown error"}`);
  }

  return createdRoute as IRoute;
}

/**
 * Parses JSON field value safely
 */
export function parseRouteSignboardField(val: any): any {
  if (val === null || val === undefined) return null;
  if (typeof val === "object") return val;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}

export type RouteExportFormat = "v1" | "v2" | "pas";

const PAS_ROUTE_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_]{0,7}$/;
/** Longest upper / lower part of a split route number: one line each on the boards. */
export const PAS_ROUTE_HALF_MAX = 6;
const PAS_ROUTE_HALF_REGEX = new RegExp(`^[A-Za-z0-9_]{1,${PAS_ROUTE_HALF_MAX}}$`);
const toPasRouteId = (value?: string | null) =>
  (value || "").trim().replaceAll("/", "_").replaceAll(" ", "_");

/**
 * Validates selected routes against PAS hardware package rules before calling /routes/export-pas.
 * Returns a list of human-readable error strings (empty when valid).
 */
export function validateRoutesForPasExport(routes: IRoute[]): string[] {
  const errors: string[] = [];
  const seenIds = new Set<string>();

  for (const r of routes) {
    if (r.version === "1.0") {
      errors.push(`Route "${r.route_number || r.id}" is V1; PAS export only supports V2 routes.`);
      continue;
    }

    const halves = r.is_split_route
      ? [toPasRouteId(r.route_number_1), toPasRouteId(r.route_number_2)]
      : null;
    const rawNumber = halves ? halves.join("_") : r.route_number || "";
    const normalizedId = halves ? rawNumber : toPasRouteId(rawNumber);

    if (halves && (rawNumber.startsWith("_") || !halves.every((h) => PAS_ROUTE_HALF_REGEX.test(h)))) {
      errors.push(
        `Route "${rawNumber}": Route #1 and Route #2 must be 1-${PAS_ROUTE_HALF_MAX} alphanumeric/underscore characters each for PAS.`
      );
    } else if (!halves && !PAS_ROUTE_ID_REGEX.test(normalizedId)) {
      errors.push(
        `Route "${rawNumber || r.id}" -> "${normalizedId}" must be 1-8 alphanumeric/underscore characters for PAS.`
      );
    } else {
      const lower = normalizedId.toLowerCase();
      if (seenIds.has(lower)) {
        errors.push(`Duplicate PAS route ID "${normalizedId}" in selection.`);
      }
      seenIds.add(lower);
    }

    const parsedStops = parseRouteSignboardField(r.stops);
    if (Array.isArray(parsedStops) && parsedStops.length > 0) {
      const internalSlides = parseRouteSignboardField(r.internal);
      getJourneyMessageErrors(Array.isArray(internalSlides) ? internalSlides : []).forEach((err) =>
        errors.push(`Route "${normalizedId || r.route_number}" ${err}`)
      );
      if (parsedStops.length < 2 || parsedStops.length > 75) {
        errors.push(
          `Route "${normalizedId || r.route_number}" has ${parsedStops.length} stop(s); PAS requires 2-75 stops (or 0 for display-only).`
        );
      }
    }
  }

  return errors;
}

/**
 * Exports routes to the controller API (V1/V2 in batches of 10, PAS as a single package),
 * caches to IndexedDB for Wi-Fi transfer, and optionally triggers a direct zip download.
 */
export async function exportRoutes(
  routes: IRoute[],
  format: RouteExportFormat,
  scope?: ExportRoutesScope
): Promise<ExportRoutesResult> {
  if (!routes.length) {
    throw new Error("No routes provided for export");
  }
  if (format === "pas") {
    const validationErrors = validateRoutesForPasExport(routes);
    if (validationErrors.length > 0) {
      throw new Error(`PAS export validation failed: ${validationErrors.join(" ")}`);
    }
  }

  const currentDate = new Date().toISOString().split("T")[0];
  const filename = `${scope?.fileNamePrefix || "routes"}_export_${format}_${currentDate}.zip`;

  if (scope?.downloadToComputer !== true) {
    return buildRouteExport(routes, format, filename, scope);
  }

  // The save window must open first: the browser allows it only right after the click.
  const target = await pickZipSaveTarget(filename);
  try {
    const result = await buildRouteExport(routes, format, filename, scope);
    await writeZipToDirectoryOrFallback(result.blob, filename, target);
    return result;
  } catch (error) {
    await discardZipSaveTarget(target);
    throw error;
  }
}

interface ExportRoutesResult {
  blob: Blob;
  filename: string;
  warningCount?: number;
}

interface ExportRoutesScope {
  organizationId?: string;
  depotId?: string;
  fileNamePrefix?: string;
  downloadToComputer?: boolean;
  saveToIndexedDb?: boolean;
  manualStop?: 0 | 1 | 2;
  pasEnabled?: boolean;
  announcementDistances?: PasAnnouncementDistancesConfig | null;
}

async function buildRouteExport(
  routes: IRoute[],
  format: RouteExportFormat,
  filename: string,
  scope?: ExportRoutesScope
): Promise<ExportRoutesResult> {
  const shouldEnsurePasDistances = format !== "v1" && (format === "pas" || Boolean(scope?.pasEnabled));
  let fallbackPasDistances: PasAnnouncementDistancesConfig | null = null;
  if (shouldEnsurePasDistances) {
    if (scope?.announcementDistances && hasValidPasAnnouncementDistances(scope.announcementDistances)) {
      fallbackPasDistances = normalizePasAnnouncementDistances(scope.announcementDistances);
    } else {
      const profileConfig = useAuthStore.getState().accessProfile?.feature_configs?.pas_announcement_distances;
      if (hasValidPasAnnouncementDistances(profileConfig)) {
        fallbackPasDistances = normalizePasAnnouncementDistances(profileConfig);
      } else {
        try {
          const fetched = await fetchPasAnnouncementDistancesConfig();
          fallbackPasDistances = fetched.config;
        } catch {
          fallbackPasDistances = normalizePasAnnouncementDistances(null);
        }
      }
    }
  }

  const rawRoutes = routes.map((r) => {
    const parsedDistances = parseRouteSignboardField(r.announcement_distances);
    const resolvedDistances = shouldEnsurePasDistances
      ? (hasValidPasAnnouncementDistances(parsedDistances)
        ? normalizePasAnnouncementDistances(parsedDistances)
        : fallbackPasDistances)
      : parsedDistances;

    return {
      ...r,
      front: parseRouteSignboardField(r.front),
      rear: parseRouteSignboardField(r.rear),
      side: parseRouteSignboardField(r.side),
      side_b: parseRouteSignboardField(r.side_b) ?? [],
      internal:
        format === "pas"
          ? parseRouteSignboardField(r.internal)
          : withoutJourneyMessages(parseRouteSignboardField(r.internal)),
      stops: parseRouteSignboardField(r.stops),
      stage_audios: parseRouteSignboardField((r as any).stage_audios),
      ...(resolvedDistances ? { announcement_distances: resolvedDistances } : {}),
    };
  });

  const apiBase = env.VITE_CONTROLLER_API_URL;
  const areaId = scope?.organizationId || routes[0]?.organization_id || "";
  const depotId = scope?.depotId || routes[0]?.depot_id || "";

  let blob: Blob;
  let warningCount: number | undefined;

  if (format === "v1") {
    const v1RoutesPayload = rawRoutes.map((route) => convertV2ToV1(route));
    const exportUrl = `${apiBase}/routes/export?areaId=${areaId}&depotId=${depotId}`;

    try {
      blob = await exportRoutesInBatches(v1RoutesPayload, async (batch) => {
        const response = await axios.post(exportUrl, batch, {
          headers: { "Content-Type": "application/json" },
          responseType: "blob",
        });
        return new Blob([response.data], { type: "application/zip" });
      });
    } catch (error: any) {
      const msg = await getExportErrorMessage(error);
      throw new Error(`V1 export failed: ${msg}`);
    }
  } else if (format === "pas") {
    const params = new URLSearchParams();
    if (depotId) params.set("depotId", depotId);
    if (scope?.manualStop !== undefined) params.set("manualStop", String(scope.manualStop));
    const queryString = params.toString();
    const exportUrl = `${apiBase}/routes/export-pas${queryString ? `?${queryString}` : ""}`;

    try {
      // PAS package has root-level pas_config.txt and messages/messages.txt, so all routes must be sent together.
      const response = await axios.post(exportUrl, rawRoutes, {
        headers: { "Content-Type": "application/json" },
        responseType: "blob",
      });
      blob = new Blob([response.data], { type: "application/zip" });
      const rawWarnings = response.headers?.["x-pas-warnings"];
      if (rawWarnings !== undefined) {
        const parsedWarnings = Number.parseInt(String(rawWarnings), 10);
        if (Number.isFinite(parsedWarnings)) {
          warningCount = parsedWarnings;
        }
      }
    } catch (error: any) {
      const msg = await getExportErrorMessage(error);
      throw new Error(`PAS export failed: ${msg}`);
    }
  } else {
    const exportUrl = `${apiBase}/routes/export-v2?areaId=${areaId}&depotId=${depotId}`;

    try {
      blob = await exportRoutesInBatches(rawRoutes, async (batch) => {
        const response = await axios.post(exportUrl, batch, {
          headers: { "Content-Type": "application/json" },
          responseType: "blob",
        });
        return new Blob([response.data], { type: "application/zip" });
      });
    } catch (error: any) {
      const msg = await getExportErrorMessage(error);
      throw new Error(`V2 export failed: ${msg}`);
    }
  }

  // Cache to IndexedDB for offline Wi-Fi transfer (replaces any previous pending package)
  if (scope?.saveToIndexedDb !== false) {
    try {
      await savePendingExport({
        blob,
        filename,
        format,
        routeCount: routes.length,
        sizeBytes: blob.size,
        createdAt: new Date().toISOString(),
        organizationId: areaId,
        depotId,
      });
    } catch (storageError) {
      console.warn("Could not cache export package in IndexedDB:", storageError);
    }
  }

  return { blob, filename, warningCount };
}

