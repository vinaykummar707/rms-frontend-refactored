import type { IRouteStopRecord, Simulation, TextConfig } from "@/shared/types/routeConfigV2";
import { getDefaultTextConfig } from "@/config/constants/defaultRouteValues";
import { normalizeLang } from "@/shared/utils/normalizeLang";

export interface RouteFieldValues {
  routeNumber?: string;
  routeNumber1?: string;
  routeNumber2?: string;
  source?: string;
  destination?: string;
  via?: string;
  separation?: string;
}

export const ROUTE_SEPARATOR_OPTIONS = ["-", "TO", "↔"] as const;

/**
 * Splits a serialized via string into individual waypoint names while preserving
 * unspaced hyphens inside stop names (e.g. "Sector-1").
 */
export const parseViaNames = (rawVia?: string | null): string[] =>
  (rawVia || "")
    .split(/[,;]|\s+-\s+|\s*->\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Returns summary text based on the simulation format for cards/previews.
 */
export const getSimulationCardText = (simulation: Simulation): string => {
  const { format } = simulation;
  const texts = simulation.texts as any;
  switch (format) {
    case "single":
      return texts?.text?.text || "Single Screen Simulation";
    case "two":
      return texts?.text?.text || "Two Screen Simulation";
    case "three":
      return texts?.upperHalfText?.text || "Three Screen Simulation";
    default:
      return "Route Simulation";
  }
};

const CHAINABLE_SLIDE_TYPES = new Set([
  "slogan",
  "slogans",
  "announcement",
  "announcements",
  "special message",
  "special messages",
  "special_message",
  "special_messages",
]);
const VALID_CHAIN_STAGES = new Set(["current", "next", "arriving"]);

/**
 * Strips unnecessary keys from a slide's `texts` based on format and split route mode.
 */
export const sanitizeSimulation = (
  sim: Simulation,
  isSplitRoute: boolean,
  allowChain = false,
): Simulation => {
  if (!sim || !sim.texts) return sim;
  const texts = { ...sim.texts } as Record<string, any>;

  const normalizedType = (sim.type || "route").trim().toLowerCase();
  const rawChain = sim.chainAfterStopStage;
  const keepChain =
    allowChain &&
    CHAINABLE_SLIDE_TYPES.has(normalizedType) &&
    typeof rawChain === "string" &&
    VALID_CHAIN_STAGES.has(rawChain);

  const rest = { ...sim };
  if (!keepChain) {
    delete rest.chainAfterStopStage;
  }

  if (sim.format === "single") {
    return {
      ...rest,
      texts: {
        text: texts.text,
      } as any,
    };
  }

  // Handle route number keys based on isSplitRoute
  if (isSplitRoute) {
    delete texts.sideText;
  } else {
    delete texts.routeNumber1;
    delete texts.routeNumber2;
  }

  // Handle layout-specific text keys
  if (sim.format === "two") {
    delete texts.upperHalfText;
    delete texts.lowerHalfText;
  } else if (sim.format === "three") {
    delete texts.text;
  }

  return { ...rest, texts: texts as any };
};

/**
 * Sanitizes all signboard slide arrays (front, side, rear, internal) within route data.
 */
export const sanitizeRouteBoards = <T extends Record<string, any>>(data: T): T => {
  if (!data) return data;
  const boards = ["front", "side", "rear", "internal"] as const;
  const cleaned: Record<string, any> = { ...data };
  const isSplit = Boolean(cleaned.is_split_route);

  boards.forEach((board) => {
    const slides = cleaned[board];
    if (Array.isArray(slides)) {
      cleaned[board] = slides.map((slide) => {
        if (typeof slide === "object" && slide !== null && "format" in slide) {
          return sanitizeSimulation(slide, isSplit, board === "internal");
        }
        return slide;
      });
    }
  });

  return cleaned as T;
};

/** Joins source and destination with the chosen route separator (default "-"). */
export const joinSourceDestination = (
  source?: string,
  destination?: string,
  separation?: string
): string =>
  [source, destination].filter(Boolean).join(` ${(separation || "").trim() || "-"} `);

const joinRouteParts = (...parts: (string | undefined)[]): string =>
  parts.filter(Boolean).join(" - ");

const ZONE_PLACEHOLDER_TEXTS: Record<string, string[]> = {
  text: ["", "Single Route Text", "Main Text", "Text"],
  sideText: ["", "Side Text"],
  upperHalfText: ["", "Upper Text"],
  lowerHalfText: ["", "Lower Text"],
  routeNumber1: ["", "1", "Route 1"],
  routeNumber2: ["", "2", "Route 2"],
};

/** Prepends "VIA " before via waypoints unless the text already starts with "VIA". */
export const formatViaLabel = (via?: string): string => {
  const trimmed = (via || "").trim();
  if (!trimmed) return "";
  return /^via\b/i.test(trimmed) ? trimmed : `VIA ${trimmed}`;
};

const formatRouteNumberDisplay = (values: RouteFieldValues): string =>
  values.routeNumber1 || values.routeNumber2
    ? [values.routeNumber1, values.routeNumber2].filter(Boolean).join("/")
    : values.routeNumber || "";

/**
 * Text a zone gets when a route slide is added.
 */
export const getRoutePresetZoneText = (
  format: Simulation["format"],
  zoneKey: string,
  values: RouteFieldValues
): string | undefined => {
  const viaLabel = formatViaLabel(values.via);
  switch (zoneKey) {
    case "text": {
      if (format === "single") {
        const routeNum = formatRouteNumberDisplay(values);
        const singleRouteText = [
          routeNum,
          joinSourceDestination(values.source, values.destination, values.separation),
          viaLabel || undefined,
        ]
          .filter(Boolean)
          .join(" - ");
        return singleRouteText || "Single Route Text";
      }
      return joinRouteParts(
        joinSourceDestination(values.source, values.destination, values.separation),
        viaLabel || undefined
      );
    }
    case "upperHalfText":
      return joinSourceDestination(values.source, values.destination, values.separation);
    case "lowerHalfText":
      return viaLabel;
    case "sideText":
      return values.routeNumber || "";
    case "routeNumber1":
      return values.routeNumber1 || "Route 1";
    case "routeNumber2":
      return values.routeNumber2 || "Route 2";
    default:
      return undefined;
  }
};

const getLegacyUnprefixedZoneText = (
  format: Simulation["format"],
  zoneKey: string,
  values: RouteFieldValues
): string | undefined => {
  const rawVia = (values.via || "").trim();
  if (!rawVia) return undefined;
  if (zoneKey === "text") {
    const endpoints = joinSourceDestination(values.source, values.destination, values.separation);
    if (format === "single") {
      return [formatRouteNumberDisplay(values), endpoints, rawVia].filter(Boolean).join(" - ");
    }
    return joinRouteParts(endpoints, rawVia);
  }
  if (zoneKey === "lowerHalfText" && format === "three") {
    return rawVia;
  }
  return undefined;
};

/**
 * True when a zone still shows auto-generated text (preset or placeholder) rather than a manual edit.
 */
export const isAutoRouteZoneText = (
  format: Simulation["format"],
  zoneKey: string,
  text: string | undefined,
  values: RouteFieldValues
): boolean => {
  const value = text ?? "";
  if (ZONE_PLACEHOLDER_TEXTS[zoneKey]?.includes(value)) return true;
  const preset = getRoutePresetZoneText(format, zoneKey, values);
  if (preset !== undefined && value === preset) return true;
  const legacy = getLegacyUnprefixedZoneText(format, zoneKey, values);
  return legacy !== undefined && value === legacy;
};

/**
 * Re-applies Route Setup changes to existing slides.
 */
export const syncSlidesWithRouteFields = (
  slides: Simulation[],
  prevValues: RouteFieldValues,
  nextValues: RouteFieldValues
): { slides: Simulation[]; changed: boolean } => {
  if (!Array.isArray(slides)) return { slides: [], changed: false };
  let changed = false;

  const next = slides.map((slide) => {
    if (!slide || !slide.texts || (slide.type && slide.type !== "route")) return slide;
    let slideChanged = false;
    const texts = { ...slide.texts } as Record<string, TextConfig | undefined>;

    Object.keys(texts).forEach((zoneKey) => {
      const zone = texts[zoneKey];
      if (!zone || typeof zone !== "object") return;
      if (!isAutoRouteZoneText(slide.format, zoneKey, zone.text, prevValues)) return;
      const nextText = getRoutePresetZoneText(slide.format, zoneKey, nextValues);
      if (nextText === undefined || nextText === zone.text) return;
      texts[zoneKey] = { ...zone, text: nextText, bitmap: "" };
      slideChanged = true;
    });

    if (!slideChanged) return slide;
    changed = true;
    return { ...slide, texts: texts as Simulation["texts"] } as Simulation;
  });

  return { slides: changed ? next : slides, changed };
};

/**
 * Migrates existing slides when toggling split route mode on/off.
 */
export const migrateSlidesOnSplitRouteToggle = (
  slides: Simulation[],
  isSplit: boolean,
  routeNumbers?: {
    routeNumber?: string;
    routeNumber1?: string;
    routeNumber2?: string;
  }
): Simulation[] => {
  if (!Array.isArray(slides)) return [];
  const fieldValues: RouteFieldValues = {
    routeNumber: routeNumbers?.routeNumber,
    routeNumber1: routeNumbers?.routeNumber1,
    routeNumber2: routeNumbers?.routeNumber2,
  };
  return slides.map((slide) => {
    if (!slide || slide.format === "single") return slide;
    const texts = { ...slide.texts } as Record<string, any>;

    if (isSplit) {
      const sideText = texts.sideText;
      const sideIsAuto =
        sideText && isAutoRouteZoneText(slide.format, "sideText", sideText.text, fieldValues);
      texts.routeNumber1 =
        texts.routeNumber1 ||
        (sideText && !sideIsAuto ? sideText : undefined) ||
        (sideText
          ? { ...sideText, text: routeNumbers?.routeNumber1 || "1", bitmap: "" }
          : getDefaultTextConfig(routeNumbers?.routeNumber1 || "1"));
      texts.routeNumber2 =
        texts.routeNumber2 ||
        getDefaultTextConfig(routeNumbers?.routeNumber2 || "2");
      delete texts.sideText;
    } else {
      const routeNumber1 = texts.routeNumber1;
      const routeNumber1IsAuto =
        routeNumber1 &&
        isAutoRouteZoneText(slide.format, "routeNumber1", routeNumber1.text, fieldValues);
      texts.sideText =
        texts.sideText ||
        (routeNumber1 && !routeNumber1IsAuto ? routeNumber1 : undefined) ||
        (routeNumber1
          ? { ...routeNumber1, text: routeNumbers?.routeNumber || "", bitmap: "" }
          : getDefaultTextConfig(routeNumbers?.routeNumber || ""));
      delete texts.routeNumber1;
      delete texts.routeNumber2;
    }

    if (slide.format === "two") {
      delete texts.upperHalfText;
      delete texts.lowerHalfText;
    } else if (slide.format === "three") {
      delete texts.text;
    }

    return { ...slide, texts: texts as any } as Simulation;
  });
};

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildLocalizedStopMap = (
  stops?: IRouteStopRecord[]
): Map<string, Map<string, string>> => {
  const byLang = new Map<string, Map<string, string>>();
  if (!Array.isArray(stops)) return byLang;

  for (const stop of stops) {
    if (!stop || !Array.isArray(stop.languages)) continue;
    const enRec = stop.languages.find((l) => normalizeLang(l.language) === "en");
    const enName = (enRec?.translitaratedtext || stop.stopName || "").trim().toLowerCase();
    if (!enName) continue;

    for (const langRec of stop.languages) {
      const code = normalizeLang(langRec.language);
      const localName = (langRec.translitaratedtext || "").trim();
      if (!localName) continue;
      let langMap = byLang.get(code);
      if (!langMap) {
        langMap = new Map<string, string>();
        byLang.set(code, langMap);
      }
      langMap.set(enName, localName);
    }
  }
  return byLang;
};

const replaceBoundaryRouteNumber = (
  text: string,
  oldNum: string,
  newNum: string
): string => {
  const trimmedOld = oldNum.trim();
  const trimmedNew = newNum.trim();
  if (!trimmedOld || !trimmedNew || trimmedOld === trimmedNew) return text;
  if (text.trim() === trimmedOld) return trimmedNew;
  const pattern = new RegExp(
    `(^|[\\s(\\[/])(${escapeRegExp(trimmedOld)})(?=$|[\\s)\\]/,;:-])`,
    "g"
  );
  return text.replace(pattern, `$1${trimmedNew}`);
};

const HAS_VIA_PREFIX_RE = /(?:^|[\s\-–—,;:])(?:via|వయా|वाया|ವಯಾ|வழியாக)\s+$/i;

const reverseMatchedViaSequence = (
  matched: string,
  viaParts: string[],
  precedingText: string
): string => {
  let reversed = matched;
  if (viaParts.length > 1) {
    const firstEsc = escapeRegExp(viaParts[0]);
    const secondEsc = escapeRegExp(viaParts[1]);
    const sepMatch = matched.match(
      new RegExp(`${firstEsc}(\\s*(?:->|-|,|;)\\s*)${secondEsc}`, "i")
    );
    const sep = sepMatch?.[1] ?? " - ";
    reversed = [...viaParts].reverse().join(sep);
  }
  return HAS_VIA_PREFIX_RE.test(precedingText) || /^via\b/i.test(reversed)
    ? reversed
    : `VIA ${reversed}`;
};

/**
 * Reverses route-type simulation slides for a return route (swapping source/destination,
 * reversing via waypoints, updating route number, and clearing stale bitmaps on changed zones)
 * while leaving slogan, special message, and stop slides untouched.
 */
export const reverseSlidesForReturnRoute = (
  slides: Simulation[],
  prevValues: RouteFieldValues,
  nextValues: RouteFieldValues,
  stops?: IRouteStopRecord[]
): { slides: Simulation[]; changed: boolean } => {
  if (!Array.isArray(slides) || slides.length === 0) {
    return { slides: Array.isArray(slides) ? slides : [], changed: false };
  }

  const localizedStops = buildLocalizedStopMap(stops);
  const oldViaParts = parseViaNames(prevValues.via);
  const oldSrc = (prevValues.source || "").trim();
  const oldDest = (prevValues.destination || "").trim();
  const oldRouteNum = (prevValues.routeNumber || "").trim();
  const newRouteNum = (nextValues.routeNumber || "").trim();

  let changed = false;

  const updated = slides.map((slide) => {
    if (!slide || !slide.texts || (slide.type && slide.type !== "route")) {
      return slide;
    }

    let slideChanged = false;
    const texts = { ...slide.texts } as Record<string, TextConfig | undefined>;

    Object.keys(texts).forEach((zoneKey) => {
      const zone = texts[zoneKey];
      if (!zone || typeof zone !== "object" || typeof zone.text !== "string") {
        return;
      }

      const lang = normalizeLang(zone.language);
      let nextText = zone.text;

      if (zoneKey === "sideText") {
        nextText = replaceBoundaryRouteNumber(zone.text, oldRouteNum, newRouteNum);
      } else if (zoneKey === "routeNumber1" || zoneKey === "routeNumber2") {
        const prevRn =
          zoneKey === "routeNumber1"
            ? (prevValues.routeNumber1 || "").trim()
            : (prevValues.routeNumber2 || "").trim();
        const nextRn =
          zoneKey === "routeNumber1"
            ? (nextValues.routeNumber1 || "").trim()
            : (nextValues.routeNumber2 || "").trim();
        if (prevRn && nextRn && prevRn !== nextRn) {
          nextText = replaceBoundaryRouteNumber(zone.text, prevRn, nextRn);
        }
      } else if (
        lang === "en" &&
        isAutoRouteZoneText(slide.format, zoneKey, zone.text, prevValues)
      ) {
        const preset = getRoutePresetZoneText(slide.format, zoneKey, nextValues);
        if (preset !== undefined) {
          nextText = preset;
        }
      } else {
        const langMap = localizedStops.get(lang);
        const localSrc = (langMap?.get(oldSrc.toLowerCase()) || oldSrc).trim();
        const localDest = (langMap?.get(oldDest.toLowerCase()) || oldDest).trim();
        const localViaParts = oldViaParts.map(
          (v) => (langMap?.get(v.toLowerCase()) || v).trim()
        );

        let working = zone.text;
        if (
          oldRouteNum &&
          newRouteNum &&
          oldRouteNum !== newRouteNum &&
          oldRouteNum !== localSrc &&
          oldRouteNum !== localDest
        ) {
          working = replaceBoundaryRouteNumber(working, oldRouteNum, newRouteNum);
        }

        const replacements: Array<{
          pattern: string;
          resolve: (m: string, before: string) => string;
          len: number;
        }> = [];

        if (localViaParts.length > 1) {
          const viaPattern = localViaParts.map(escapeRegExp).join("\\s*(?:->|-|,|;)\\s*");
          replacements.push({
            pattern: viaPattern,
            resolve: (m, before) => reverseMatchedViaSequence(m, localViaParts, before),
            len: localViaParts.join(" - ").length,
          });
        } else if (
          localViaParts.length === 1 &&
          localViaParts[0] &&
          localViaParts[0].toLowerCase() !== localSrc.toLowerCase() &&
          localViaParts[0].toLowerCase() !== localDest.toLowerCase()
        ) {
          replacements.push({
            pattern: escapeRegExp(localViaParts[0]),
            resolve: (m, before) => reverseMatchedViaSequence(m, localViaParts, before),
            len: localViaParts[0].length,
          });
        }

        if (localSrc && localDest && localSrc.toLowerCase() !== localDest.toLowerCase()) {
          replacements.push({
            pattern: escapeRegExp(localSrc),
            resolve: () => localDest,
            len: localSrc.length,
          });
          replacements.push({
            pattern: escapeRegExp(localDest),
            resolve: () => localSrc,
            len: localDest.length,
          });
        }

        if (replacements.length > 0) {
          replacements.sort((a, b) => b.len - a.len);
          const combined = new RegExp(
            replacements.map((r) => `(${r.pattern})`).join("|"),
            "g"
          );
          working = working.replace(combined, (fullMatch, ...args) => {
            const offset = args[replacements.length] as number;
            const before = working.slice(0, offset);
            for (let i = 0; i < replacements.length; i++) {
              if (args[i] !== undefined) {
                return replacements[i].resolve(fullMatch, before);
              }
            }
            return fullMatch;
          });
        }

        nextText = working;
      }

      if (nextText !== zone.text) {
        texts[zoneKey] = {
          ...zone,
          text: nextText,
          bitmap: "",
          fontWidth: 0,
        };
        slideChanged = true;
      }
    });

    if (!slideChanged) return slide;
    changed = true;
    return { ...slide, texts: texts as Simulation["texts"] } as Simulation;
  });

  return { slides: changed ? updated : slides, changed };
};

