import type { ThemeCategory, ThemeCollection, ThemeId } from "./theme.types";

export const THEME_STORAGE_KEY = "navitronix-rms-theme";
export const LEGACY_THEME_STORAGE_KEY = "theme";
export const THEME_ATTRIBUTE = "data-theme";

export const DEFAULT_THEME_ID: ThemeId = "premium-enterprise";
export const LIGHT_DEFAULT_THEME_ID: ThemeId = "premium-enterprise";
export const DARK_DEFAULT_THEME_ID: ThemeId = "dark-premium";

export const VALID_THEME_IDS: readonly ThemeId[] = [
  "premium-enterprise",
  "vivid-saas",
  "rich-automotive",
  "dark-premium",
  "ocean-blue",
  "royal-amethyst",
  "forest-sage",
  "solar-amber",
  "rose-quartz",
  "nordic-frost",
  "graphite-pro",
  "cyber-indigo",
  "terracotta-studio",
  "electric-cobalt",
  "champagne-luxe",
  "midnight-aurora",
  "mtn-south-africa",
  "neon-volt",
  "neon-volt-light",
  "neon-volt-teal",
  "neon-volt-teal-light",
  "ember-studio",
  "neon-volt-soft",
  "neon-volt-soft-light",
  "indigo-volt-soft",
  "indigo-volt-soft-light",
  "hostinger-light",
  "hostinger-dark",
] as const;

export const THEME_COLLECTIONS_ORDER: readonly ThemeCollection[] = [
  "Signature",
  "Professional",
  "Expressive",
  "Natural",
  "Technical",
  "Luxury",
] as const;

export const THEME_CATEGORIES_ORDER: readonly ThemeCategory[] = [
  "Professional",
  "Expressive",
  "Natural",
  "Minimal",
  "Technical",
  "Luxury",
] as const;

export const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)";
