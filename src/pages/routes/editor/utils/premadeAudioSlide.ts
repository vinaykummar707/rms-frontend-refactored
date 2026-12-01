import { AVAILABLE_LANGUAGES } from "@/config/constants/languages";
import {
  DEFAULT_SIMULATION_HEIGHT,
  DEFAULT_SIMULATION_WIDTH,
  getDefaultSingleSimulation,
} from "@/config/constants/defaultRouteValues";
import {
  buildZoneBitmapParams,
  fetchBitmapMatrix,
} from "@/features/bitmap/services/bitmapService";
import { normalizeLang } from "@/shared/utils/normalizeLang";
import { getBitmapColumns } from "@/shared/utils/measurements";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import type { Simulation, SingleSimulationTexts } from "@/shared/types/routeConfigV2";

/**
 * Normalizes a Premade Audio locale code (e.g. "en-IN", "kn-IN") into a
 * short route language code supported by AVAILABLE_LANGUAGES ("en", "kn", etc.).
 */
export function resolveRouteLanguageFromPremade(language?: string | null): string {
  const normalized = normalizeLang(language || undefined);
  const match = AVAILABLE_LANGUAGES.find(
    (lang) => lang.code.toLowerCase() === normalized
  );
  return match ? match.code : "en";
}

/**
 * Returns the text displayed on the LED signboard for a premade audio record.
 * Strictly prioritizes `announcement_text`, falling back to `reference_text`.
 */
export function getPremadeSlideText(
  audio: Pick<IPremadeAudio, "announcement_text" | "reference_text">
): string {
  const announcement = (audio.announcement_text || "").trim();
  if (announcement) return announcement;
  return (audio.reference_text || "").trim();
}

export interface CreatePremadeSlideOptions {
  height?: Simulation["height"];
  width?: Simulation["width"];
  getDefaultFontHeightForLanguage: (lang: string, zoneKey: string) => number;
  getFontFileByLanguage: (
    lang: string,
    zoneKey: string,
    fontHeight?: number
  ) => string;
  fetchBitmap?: typeof fetchBitmapMatrix;
}

/**
 * Creates a single-line V2 internal board slide from a Premade Audio item,
 * generates its LED bitmap using the resolved route language and board height,
 * and attaches `audioFileUrl` / `audioFileName` for playback & export.
 */
export async function createInternalSlideFromPremadeAudio(
  audio: IPremadeAudio,
  options: CreatePremadeSlideOptions
): Promise<{ slide: Simulation; bitmapFailed: boolean }> {
  const {
    height = DEFAULT_SIMULATION_HEIGHT,
    width = DEFAULT_SIMULATION_WIDTH,
    getDefaultFontHeightForLanguage,
    getFontFileByLanguage,
    fetchBitmap = fetchBitmapMatrix,
  } = options;

  const slideText = getPremadeSlideText(audio) || "Announcement";
  const routeLang = resolveRouteLanguageFromPremade(audio.language);
  const defaultLangHeight = getDefaultFontHeightForLanguage(routeLang, "text") || height;
  const resolvedFontHeight = Math.min(defaultLangHeight, height);

  const slide = getDefaultSingleSimulation(slideText, "special message");
  slide.height = height;
  slide.width = width;
  slide.audioFileUrl = audio.url || null;
  slide.audioFileName = audio.file_name || null;
  slide.audioSource = "premade";
  slide.audioStoragePath = null;

  const baseText = (slide.texts as SingleSimulationTexts).text;
  const textZone = {
    ...baseText,
    text: slideText,
    language: routeLang,
    fontHeight: resolvedFontHeight,
    scrollType: "Right To Left" as const,
    scrollSpeed: 4,
    fontWeight: "Bold" as const,
  };

  let bitmapFailed = false;
  try {
    const fontFamily = getFontFileByLanguage(routeLang, "text", resolvedFontHeight);
    const params = buildZoneBitmapParams(textZone, {
      rows: height,
      fontFamily,
      isRouteNumber: false,
    });
    const bitmap = await fetchBitmap(params);
    if (bitmap && bitmap.trim().length > 0) {
      textZone.bitmap = bitmap;
      textZone.fontWidth = getBitmapColumns(bitmap);
    } else {
      bitmapFailed = true;
    }
  } catch (err) {
    console.warn("[premadeAudioSlide] Failed to fetch bitmap for premade audio:", err);
    bitmapFailed = true;
  }

  slide.texts = {
    text: textZone,
  };

  return { slide, bitmapFailed };
}
