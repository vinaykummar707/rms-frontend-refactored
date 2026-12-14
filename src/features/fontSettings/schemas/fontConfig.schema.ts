import { z } from "zod";
import { texts, type ITextConfigStructure, type ITextProperties } from "@/shared/types/textConfig";

const FONT_HEIGHT_LIST_REGEX = /^\s*[1-9]\d*(\s*,\s*[1-9]\d*)*\s*$/;

export const textPropertiesSchema = z.object({
  fontHeight: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || FONT_HEIGHT_LIST_REGEX.test(val),
      "Enter comma-separated positive numbers (e.g. 7,8,10)"
    ),
  fontFamily8: z.string().trim().max(120, "Font family must be 120 characters or less"),
  fontFamily16: z.string().trim().max(120, "Font family must be 120 characters or less"),
  fontFamily32: z.string().trim().max(120, "Font family must be 120 characters or less"),
});

export const fontConfigStructureSchema = z.object({
  sideText: textPropertiesSchema,
  text: textPropertiesSchema,
  upperHalfText: textPropertiesSchema,
  lowerHalfText: textPropertiesSchema,
  routeNumber1: textPropertiesSchema,
  routeNumber2: textPropertiesSchema,
});

export const fontConfigFormSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Language code is required")
    .max(20, "Language code must be 20 characters or less"),
  name: z
    .string()
    .trim()
    .min(1, "Language name is required")
    .max(60, "Language name must be 60 characters or less"),
  config: fontConfigStructureSchema,
});

export type FontConfigFormValues = z.infer<typeof fontConfigFormSchema>;

export const EMPTY_TEXT_PROPERTIES: ITextProperties = {
  fontHeight: "",
  fontFamily8: "",
  fontFamily16: "",
  fontFamily32: "",
};

export function createEmptyTextConfigStructure(): ITextConfigStructure {
  return {
    sideText: { ...EMPTY_TEXT_PROPERTIES },
    text: { ...EMPTY_TEXT_PROPERTIES },
    upperHalfText: { ...EMPTY_TEXT_PROPERTIES },
    lowerHalfText: { ...EMPTY_TEXT_PROPERTIES },
    routeNumber1: { ...EMPTY_TEXT_PROPERTIES },
    routeNumber2: { ...EMPTY_TEXT_PROPERTIES },
  };
}

export function normalizeFontHeightList(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return trimmed
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(",");
}

export function parseFontConfigStructure(
  raw: string | Partial<ITextConfigStructure> | null | undefined
): ITextConfigStructure {
  const base = createEmptyTextConfigStructure();
  if (!raw) return base;

  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return base;
    }
  }

  if (!parsed || typeof parsed !== "object") return base;
  const record = parsed as Record<string, Partial<ITextProperties> | undefined>;

  for (const key of texts) {
    const zone = record[key];
    if (zone && typeof zone === "object") {
      base[key] = {
        fontHeight: typeof zone.fontHeight === "string" ? zone.fontHeight : "",
        fontFamily8: typeof zone.fontFamily8 === "string" ? zone.fontFamily8 : "",
        fontFamily16: typeof zone.fontFamily16 === "string" ? zone.fontFamily16 : "",
        fontFamily32: typeof zone.fontFamily32 === "string" ? zone.fontFamily32 : "",
      };
    }
  }

  return base;
}

export function hasDuplicateLanguageCode(
  code: string,
  configs: Array<{ id: string; code: string }>,
  excludeId?: string | null
): boolean {
  const normalized = code.trim().toLowerCase();
  if (!normalized) return false;
  return configs.some(
    (item) => item.id !== excludeId && item.code.trim().toLowerCase() === normalized
  );
}

export const FONT_ZONE_META: Record<
  (typeof texts)[number],
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeVariant: "brand" | "destructive" | "secondary" | "warning" | "info";
  }
> = {
  sideText: {
    label: "Side Text",
    shortLabel: "sideText",
    description: "Secondary side destination band",
    badgeVariant: "brand",
  },
  text: {
    label: "Main Text",
    shortLabel: "text",
    description: "Primary single or two-line scroll text",
    badgeVariant: "info",
  },
  upperHalfText: {
    label: "Upper Half Text",
    shortLabel: "upperHalfText",
    description: "Top split row on 3-zone displays",
    badgeVariant: "secondary",
  },
  lowerHalfText: {
    label: "Lower Half Text",
    shortLabel: "lowerHalfText",
    description: "Bottom split row on 3-zone displays",
    badgeVariant: "warning",
  },
  routeNumber1: {
    label: "Route Number 1",
    shortLabel: "routeNumber1",
    description: "Primary route number badge zone",
    badgeVariant: "destructive",
  },
  routeNumber2: {
    label: "Route Number 2",
    shortLabel: "routeNumber2",
    description: "Secondary split-route number zone",
    badgeVariant: "brand",
  },
};
