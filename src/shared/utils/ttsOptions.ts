import { INDIAN_LANGUAGES, DEFAULT_LANGUAGE } from "../../../server/voices";
import { normalizeLang } from "@/shared/utils/normalizeLang";

export const EDGE_TTS_SPEED_OPTIONS = [
  { value: "-8%", label: "0.90x (Clear)" },
  { value: "-4%", label: "0.95x (Transit)" },
  { value: "+0%", label: "1.00x (Normal)" },
  { value: "+5%", label: "1.05x (Fast)" },
] as const;

export const EDGE_TTS_LANGUAGE_OPTIONS = INDIAN_LANGUAGES.map((l) => ({
  value: l.code,
  label: `${l.name} (${l.nativeName})`,
}));

/**
 * Creates a URL/filesystem-safe slug prefix for stored audio filenames.
 */
export function slugifyAudioText(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

/**
 * Maps a route editor language code (e.g. "en", "kn", "hi") into the matching
 * Edge-TTS locale code (e.g. "en-IN", "kn-IN", "hi-IN"). Falls back to DEFAULT_LANGUAGE.
 */
export function resolveTtsLocaleFromRouteLang(routeLang?: string | null): string {
  const normalized = normalizeLang(routeLang || undefined);
  const match = INDIAN_LANGUAGES.find(
    (l) =>
      l.code.toLowerCase() === (routeLang || "").toLowerCase().trim() ||
      l.code.split("-")[0].toLowerCase() === normalized
  );
  return match ? match.code : DEFAULT_LANGUAGE;
}

/**
 * Extracts a Supabase Storage object path inside the 'audios' bucket from either
 * a stored `storagePath` or a public storage URL when `audioSource === "on_demand"`
 * (or under `slogans/`). Returns null if the path does not belong to on-demand slogan storage.
 */
export function resolveOnDemandAudioStoragePath(
  audioStoragePath?: string | null,
  audioFileUrl?: string | null,
  audioSource?: "premade" | "on_demand" | null
): string | null {
  if (audioSource === "premade") return null;

  if (audioStoragePath && audioStoragePath.trim()) {
    return audioStoragePath.trim();
  }

  if (audioFileUrl) {
    const marker = "/storage/v1/object/public/audios/";
    const idx = audioFileUrl.indexOf(marker);
    if (idx !== -1) {
      const candidate = decodeURIComponent(audioFileUrl.slice(idx + marker.length).split("?")[0]);
      if (candidate.startsWith("slogans/")) {
        return candidate;
      }
    }
  }

  return null;
}
