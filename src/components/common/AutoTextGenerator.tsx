import React, { useEffect, useState } from "react";
import { fetchTransliteration } from "@/shared/utils/transliteration";
import type { SimulationFormat, SimulationType } from "@/shared/types/routeConfigV2";
import {
  getRoutePresetZoneText,
  isAutoRouteZoneText,
  joinSourceDestination,
  type RouteFieldValues,
} from "@/shared/utils/simulationUtils";

type RouteTextInput = RouteFieldValues & {
  route_number?: string;
  route_number_1?: string;
  route_number_2?: string;
  is_split_route?: boolean;
  split_route?: boolean;
  splitRoute?: boolean;
};

interface AutoTextGeneratorProps {
  route: RouteTextInput | null | undefined;
  targetLang: string;
  isRouteNumber?: boolean;
  fieldKey?: string;
  text?: string;
  currentTextOnly?: boolean;
  simulationFormat?: SimulationFormat;
  simulationType?: SimulationType;
  variant?: "select" | "list";
  onSelect: (value: string) => void;
}

interface RouteCombo {
  value: string;
  category: string;
}

const CATEGORY_ORDER = [
  "Route Number",
  "Combined Format",
  "Route + Destination",
  "Destination Text",
  "Source ⇄ Destination",
  "Via",
  "Current Text",
];

function dedupeCombos(combos: RouteCombo[]): RouteCombo[] {
  const seen = new Set<string>();
  return combos.filter((combo) => {
    if (!combo.value || seen.has(combo.value)) return false;
    seen.add(combo.value);
    return true;
  });
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getRouteNumberTokens(route: RouteTextInput | null | undefined): string[] {
  if (!route) return [];

  const splitRoute = Boolean(
    route.splitRoute ?? route.split_route ?? route.is_split_route
  );
  const routeNumber = (route.routeNumber ?? route.route_number ?? "").toString().trim();
  const routeNumber1 = (route.routeNumber1 ?? route.route_number_1 ?? "").toString().trim();
  const routeNumber2 = (route.routeNumber2 ?? route.route_number_2 ?? "").toString().trim();

  const tokens: string[] = [];
  if (splitRoute) {
    if (routeNumber1 && routeNumber2) tokens.push(`${routeNumber1}/${routeNumber2}`);
    if (routeNumber1) tokens.push(routeNumber1);
    if (routeNumber2) tokens.push(routeNumber2);
  } else if (routeNumber) {
    tokens.push(routeNumber);
  }

  return tokens.filter((str, idx, arr) => !!str && arr.indexOf(str) === idx);
}

async function transliterateComboPreservingNumbers(
  combo: string,
  targetLang: string,
  routeNumberTokens: string[],
  transliterate: (word: string, langCode: string) => Promise<string[]> = fetchTransliteration
): Promise<string> {
  if (routeNumberTokens.length === 0) {
    const [result] = await transliterate(combo, targetLang);
    return result || combo;
  }

  const sortedTokens = [...routeNumberTokens].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${sortedTokens.map(escapeRegExp).join("|")})`, "g");
  const parts = combo.split(pattern);

  const translatedParts = await Promise.all(
    parts.map(async (part) => {
      if (!part || routeNumberTokens.includes(part)) return part;
      const [result] = await transliterate(part, targetLang);
      return result || part;
    })
  );

  return translatedParts.join("");
}

export function generateCombinations(
  route: RouteTextInput | null | undefined,
  isRouteNumber: boolean = false,
  fieldKey?: string,
  text?: string,
  currentTextOnly: boolean = false
): RouteCombo[] {
  if (currentTextOnly) {
    return text && text.trim()
      ? [{ value: text.trim(), category: "Current Text" }]
      : [];
  }

  if (!route) return [];

  const splitRoute = Boolean(
    route.splitRoute ?? route.split_route ?? route.is_split_route
  );
  const routeNumber = (route.routeNumber ?? route.route_number ?? "").toString().trim();
  const routeNumber1 = (route.routeNumber1 ?? route.route_number_1 ?? "").toString().trim();
  const routeNumber2 = (route.routeNumber2 ?? route.route_number_2 ?? "").toString().trim();
  const sep = route.separation || "-";
  const source = (route.source || "").toString().trim();
  const destination = (route.destination || "").toString().trim();
  const via = (route.via || "").toString().trim();

  if (isRouteNumber) {
    const routeNumberOptions: RouteCombo[] = [];
    if (splitRoute) {
      const combined = routeNumber1 && routeNumber2 ? `${routeNumber1}/${routeNumber2}` : "";

      if (fieldKey === "routeNumber1") {
        if (routeNumber1) routeNumberOptions.push({ value: routeNumber1, category: "Route Number" });
        if (combined) routeNumberOptions.push({ value: combined, category: "Combined Format" });
      } else if (fieldKey === "routeNumber2") {
        if (routeNumber2) routeNumberOptions.push({ value: routeNumber2, category: "Route Number" });
        if (combined) routeNumberOptions.push({ value: combined, category: "Combined Format" });
      } else {
        if (combined) routeNumberOptions.push({ value: combined, category: "Combined Format" });
        if (routeNumber1) routeNumberOptions.push({ value: routeNumber1, category: "Route Number" });
        if (routeNumber2) routeNumberOptions.push({ value: routeNumber2, category: "Route Number" });
      }
    } else {
      if (routeNumber) routeNumberOptions.push({ value: routeNumber, category: "Route Number" });
    }

    if (text && text.trim()) {
      routeNumberOptions.push({ value: text.trim(), category: "Current Text" });
    }

    return dedupeCombos(routeNumberOptions);
  }

  const combos: RouteCombo[] = [];
  const primaryNumber = splitRoute
    ? routeNumber1 && routeNumber2 ? `${routeNumber1}/${routeNumber2}` : routeNumber1 || routeNumber2
    : routeNumber;

  if (splitRoute) {
    if (routeNumber1 && routeNumber2) {
      combos.push({ value: `${routeNumber1}/${routeNumber2}`, category: "Route Number" });
    }
    if (routeNumber1) combos.push({ value: routeNumber1, category: "Route Number" });
    if (routeNumber2) combos.push({ value: routeNumber2, category: "Route Number" });
  } else if (routeNumber) {
    combos.push({ value: routeNumber, category: "Route Number" });
  }

  if (source && destination) {
    combos.push({ value: `${source} ${sep} ${destination}`, category: "Source ⇄ Destination" });
    combos.push({ value: `${destination} ${sep} ${source}`, category: "Source ⇄ Destination" });
  }

  if (primaryNumber && destination) {
    combos.push({ value: `${primaryNumber} ${sep} ${destination}`, category: "Route + Destination" });
    combos.push({ value: `${primaryNumber} ${destination}`, category: "Route + Destination" });
  }

  if (primaryNumber && source) {
    combos.push({ value: `${primaryNumber} ${sep} ${source}`, category: "Route + Destination" });
  }

  if (primaryNumber && source && destination) {
    combos.push({ value: `${primaryNumber} ${sep} ${source} ${sep} ${destination}`, category: "Combined Format" });
    combos.push({ value: `${primaryNumber} ${source} ${sep} ${destination}`, category: "Combined Format" });
    if (via) {
      const viaText = /^via\b/i.test(via) ? via : `VIA ${via}`;
      combos.push({ value: `${primaryNumber} ${sep} ${source} ${sep} ${destination} ${viaText}`, category: "Combined Format" });
      combos.push({ value: `${primaryNumber} ${source} ${sep} ${destination} ${viaText}`, category: "Combined Format" });
    }
  }

  if (destination) combos.push({ value: destination, category: "Route + Destination" });
  if (source) combos.push({ value: source, category: "Source ⇄ Destination" });

  if (via) {
    combos.push({ value: `VIA ${via}`, category: "Via" });
    combos.push({ value: via, category: "Via" });
    if (destination) {
      combos.push({ value: `${destination} VIA ${via}`, category: "Via" });
    }
  }

  if (text && text.trim()) {
    combos.push({ value: text.trim(), category: "Current Text" });
  }

  return dedupeCombos(combos);
}

export function generateZoneCombinations(
  route: RouteTextInput | null | undefined,
  format: SimulationFormat,
  fieldKey: string,
  text: string,
  simulationType?: SimulationType,
): RouteCombo[] {
  const trimmedText = text.trim();
  const current: RouteCombo[] = trimmedText ? [{ value: trimmedText, category: "Current Text" }] : [];
  if (!route || (simulationType && simulationType !== "route")) return current;

  const split = Boolean(route.is_split_route ?? route.splitRoute ?? route.split_route);
  const via = String(route.via ?? "").trim();
  const values: RouteFieldValues = {
    routeNumber: split ? "" : String(route.route_number ?? route.routeNumber ?? "").trim(),
    routeNumber1: split ? String(route.route_number_1 ?? route.routeNumber1 ?? "").trim() : "",
    routeNumber2: split ? String(route.route_number_2 ?? route.routeNumber2 ?? "").trim() : "",
    source: String(route.source ?? "").trim(),
    destination: String(route.destination ?? "").trim(),
    via: via && (/^via\b/i.test(via) ? via : `VIA ${via}`),
    separation: route.separation,
  };
  const zone = fieldKey === "routeNumber" ? "sideText" : fieldKey;
  const routeNumber = split
    ? [values.routeNumber1, values.routeNumber2].filter(Boolean).join("/")
    : values.routeNumber;
  const endpoints = joinSourceDestination(values.source, values.destination, values.separation);
  const preset = getRoutePresetZoneText(format, zone, values) ?? "";
  const combos: RouteCombo[] = [];
  let initialText = preset;

  if (format === "single" && zone === "text") {
    initialText = [routeNumber, endpoints, via].filter(Boolean).join(" - ");
    if (initialText) combos.push({ value: preset, category: "Combined Format" });
    if (routeNumber && values.destination) {
      combos.push({
        value: [routeNumber, values.destination].join(" - "),
        category: "Route + Destination",
      });
    }
  } else if ((format === "two" && zone === "text") || (format === "three" && zone === "upperHalfText")) {
    if (format === "two") initialText = [endpoints, via].filter(Boolean).join(" - ");
    combos.push(
      { value: preset, category: "Destination Text" },
      { value: values.destination || "", category: "Destination Text" },
    );
  } else if (format === "three" && zone === "lowerHalfText") {
    initialText = via;
    combos.push({ value: preset, category: "Via" });
  } else if (format !== "single") {
    const number = split
      ? zone === "routeNumber1" ? values.routeNumber1 : zone === "routeNumber2" ? values.routeNumber2 : ""
      : zone === "sideText" ? values.routeNumber : "";
    if (number) combos.push({ value: number, category: "Route Number" });
  }

  if (trimmedText !== initialText && !isAutoRouteZoneText(format, zone, trimmedText, values)) {
    combos.push(...current);
  }
  return dedupeCombos(combos);
}

export async function buildSuggestionsForLanguage(
  englishCombos: RouteCombo[],
  route: RouteTextInput | null | undefined,
  targetLang: string,
  transliterate: (word: string, langCode: string) => Promise<string[]> = fetchTransliteration
): Promise<RouteCombo[]> {
  if (!englishCombos.length) return [];

  const normalizedLang = (targetLang || "en").toLowerCase().replace(/\d+$/, "");
  if (normalizedLang === "en" || normalizedLang === "english") {
    return englishCombos;
  }

  const routeNumberTokens = getRouteNumberTokens(route);

  const translatedGroups = await Promise.all(
    englishCombos.map(async (combo): Promise<RouteCombo[]> => {
      if (combo.category === "Route Number") {
        try {
          const [translatedValue] = await transliterate(combo.value, normalizedLang);
          if (translatedValue && translatedValue !== combo.value) {
            return [combo, { ...combo, value: translatedValue }];
          }
        } catch (err) {
          console.error("Transliteration failed for:", combo.value, err);
        }
        return [combo];
      }

      try {
        const translatedValue = await transliterateComboPreservingNumbers(
          combo.value,
          normalizedLang,
          routeNumberTokens,
          transliterate
        );
        return [{ ...combo, value: translatedValue }];
      } catch (err) {
        console.error("Transliteration failed for:", combo.value, err);
        return [combo];
      }
    })
  );

  return dedupeCombos(translatedGroups.flat());
}

export const AutoTextGenerator: React.FC<AutoTextGeneratorProps> = ({
  route,
  targetLang,
  isRouteNumber = false,
  fieldKey,
  text = "",
  currentTextOnly = false,
  simulationFormat,
  simulationType,
  onSelect,
}) => {
  const [translated, setTranslated] = useState<{
    source: RouteCombo[];
    language: string;
    suggestions: RouteCombo[];
  } | null>(null);

  const englishCombos = React.useMemo(
    () => simulationFormat && fieldKey && !currentTextOnly
      ? generateZoneCombinations(route, simulationFormat, fieldKey, text, simulationType)
      : generateCombinations(route, isRouteNumber, fieldKey, text, currentTextOnly),
    [route, isRouteNumber, fieldKey, text, currentTextOnly, simulationFormat, simulationType]
  );
  const language = (targetLang || "en").toLowerCase().replace(/\d+$/, "");
  const usesOriginal = language === "en" || language === "english";
  const matchesSelection = translated?.source === englishCombos && translated.language === language;
  const suggestions = usesOriginal ? englishCombos : matchesSelection ? translated.suggestions : [];
  const loading = !usesOriginal && englishCombos.length > 0 && !matchesSelection;

  useEffect(() => {
    if (usesOriginal || !englishCombos.length) return;
    let isMounted = true;

    buildSuggestionsForLanguage(englishCombos, route, language).then((suggestions) => {
      if (isMounted) {
        setTranslated({ source: englishCombos, language, suggestions });
      }
    });

    return () => {
      isMounted = false;
    };
  }, [englishCombos, route, language, usesOriginal]);

  const groupedSuggestions = CATEGORY_ORDER.map((category) => ({
    category,
    items: suggestions.filter((combo) => combo.category === category),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="flex flex-col max-h-[360px] overflow-y-auto divide-y divide-border/40 pr-1">
      {loading && (
        <div className="px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-warning animate-pulse" />
          Transliterating suggestions...
        </div>
      )}
      {groupedSuggestions.map((group) => (
        <div key={group.category} className="py-1">
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            {group.category}
          </div>
          <div className="flex flex-col gap-0.5 px-1">
            {group.items.map((combo, idx) => (
              <button
                key={`${group.category}-${combo.value}-${idx}`}
                type="button"
                onClick={() => onSelect(combo.value)}
                className="w-full text-left px-2.5 py-1.5 text-xs rounded-md text-foreground hover:bg-accent active:bg-accent/80 transition-colors flex items-center justify-between group cursor-pointer"
              >
                <span className="font-medium truncate">{combo.value}</span>
                <span className="text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 flex-none ml-2 font-mono">
                  Pick ↵
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {!loading && groupedSuggestions.length === 0 && (
        <div className="p-3 text-xs text-muted-foreground text-center">
          {currentTextOnly || (simulationType && simulationType !== "route")
            ? "No text to transliterate. Enter text first."
            : "No suggestions for this text zone. Enter route details or type text first."}
        </div>
      )}
    </div>
  );
};

export default AutoTextGenerator;
