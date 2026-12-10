import { useLanguageConfigs } from "@/features/fontSettings/context/LanguageConfigContext";
import { normalizeLang } from "@/shared/utils/normalizeLang";

export { normalizeLang };

const SCRIPT_FALLBACKS: Record<string, string> = {
  hi: "Noto Sans Devanagari",
  mr: "Noto Sans Devanagari",
  kn: "Noto Sans Kannada",
  te: "Noto Sans Telugu",
  ta: "Noto Sans Tamil",
  ml: "Noto Sans Malayalam",
  bn: "Noto Sans Bengali",
  gu: "Noto Sans Gujarati",
  pa: "Noto Sans Gurmukhi",
  en: "Arial",
};

export function getFallbackFontFamily(lang?: string): string {
  return SCRIPT_FALLBACKS[normalizeLang(lang)] || "Arial";
}

type FontConfigSection = {
  fontHeight?: string | number | null;
  fontFamily8?: string;
  fontFamily16?: string;
  fontFamily32?: string;
};

const parseConfiguredFontHeights = (
  rawHeights?: string | number | null
): number[] => {
  if (rawHeights === undefined || rawHeights === null) {
    return [];
  }

  const values = String(rawHeights)
    .split(",")
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isFinite(value) && value > 0);

  return Array.from(new Set(values)).sort((a, b) => a - b);
};

const getFontFamilyByHeight = (
  fontHeight: number,
  configForSection: FontConfigSection,
  fallbackFont: string
): string => {
  const use8 = fontHeight <= 8;
  const use16 = fontHeight > 8 && fontHeight <= 16;

  const fontFamily = use8
    ? configForSection.fontFamily8 || fallbackFont
    : use16
    ? configForSection.fontFamily16 || fallbackFont
    : configForSection.fontFamily32 || configForSection.fontFamily16 || fallbackFont;

  return fontFamily && fontFamily !== "Arial" ? fontFamily : fallbackFont;
};

export function useFontFileByLanguage() {
  const offsetConfigs = useLanguageConfigs();

  return (lang: string, key: string, fontHeight?: number): string => {
    const targetLang = normalizeLang(lang);
    const fallbackFont = getFallbackFontFamily(targetLang);

    const langObj = offsetConfigs?.configs?.find(
      (language: any) =>
        normalizeLang(language.code) === targetLang ||
        language.name?.toLowerCase() === targetLang
    );
    if (!langObj || !langObj.config) return fallbackFont;

    const langConfig = langObj.config as any;
    const configForSection: FontConfigSection =
      langConfig[key] || langConfig["text"] || langConfig["sideText"];
    if (!configForSection) return fallbackFont;

    const configuredHeights = parseConfiguredFontHeights(configForSection.fontHeight);

    if (typeof fontHeight === "number" && Number.isFinite(fontHeight)) {
      const normalizedHeight = Math.round(fontHeight);
      if (configuredHeights.includes(normalizedHeight)) {
        return getFontFamilyByHeight(normalizedHeight, configForSection, fallbackFont);
      }

      return getFontFamilyByHeight(fontHeight, configForSection, fallbackFont);
    }

    return getFontFamilyByHeight(16, configForSection, fallbackFont);
  };
}

export function useFontHeightsForLanguage() {
  const offsetConfigs = useLanguageConfigs();

  return (lang: string, key: string): number[] => {
    const targetLang = normalizeLang(lang);
    const langObj = offsetConfigs?.configs?.find(
      (language: any) =>
        normalizeLang(language.code) === targetLang ||
        language.name?.toLowerCase() === targetLang
    );
    if (!langObj || !langObj.config) return [];

    const langConfig = langObj.config as any;
    const configForSection: FontConfigSection =
      langConfig[key] || langConfig["text"] || langConfig["sideText"];
    if (!configForSection) return [];

    return parseConfiguredFontHeights(configForSection.fontHeight);
  };
}

export function useFontHeightForLanguage() {
  const getConfiguredHeights = useFontHeightsForLanguage();

  return (lang: string, key: string): number => {
    const configuredHeights = getConfiguredHeights(lang, key);
    return configuredHeights[0] || 16;
  };
}
