/**
 * Normalizes a display or Edge-TTS language identifier (e.g. "kn-IN", "English", "hi1")
 * into its base 2-letter language code ("kn", "en", "hi", etc.).
 */
export const normalizeLang = (l?: string): string => {
  if (!l) return "en";
  const lower = l.toLowerCase().trim();
  const base = lower.split("-")[0].replace(/\d+$/, "");
  if (base === "english" || base === "en") return "en";
  if (base === "hindi" || base === "hi") return "hi";
  if (base === "telugu" || base === "te") return "te";
  if (base === "kannada" || base === "kn") return "kn";
  if (base === "tamil" || base === "ta") return "ta";
  if (base === "marathi" || base === "mr") return "mr";
  if (base === "malayalam" || base === "ml") return "ml";
  if (base === "bengali" || base === "bn") return "bn";
  if (base === "gujarati" || base === "gu") return "gu";
  return base;
};
