export type ThemeId =
  | "premium-enterprise"
  | "vivid-saas"
  | "rich-automotive"
  | "dark-premium"
  | "ocean-blue"
  | "royal-amethyst"
  | "forest-sage"
  | "solar-amber"
  | "rose-quartz"
  | "nordic-frost"
  | "graphite-pro"
  | "cyber-indigo"
  | "terracotta-studio"
  | "electric-cobalt"
  | "champagne-luxe"
  | "midnight-aurora"
  | "mtn-south-africa"
  | "neon-volt"
  | "neon-volt-light"
  | "neon-volt-teal"
  | "neon-volt-teal-light"
  | "ember-studio"
  | "neon-volt-soft"
  | "neon-volt-soft-light"
  | "indigo-volt-soft"
  | "indigo-volt-soft-light"
  | "hostinger-light"
  | "hostinger-dark";

export type ThemeMode = "light" | "dark";

export type ThemeDensity = "compact" | "balanced" | "comfortable";

export type ThemeCategory =
  | "Professional"
  | "Expressive"
  | "Natural"
  | "Minimal"
  | "Technical"
  | "Luxury";

export type ThemeCollection =
  | "Signature"
  | "Professional"
  | "Expressive"
  | "Natural"
  | "Technical"
  | "Luxury";

export interface ThemePreviewPalette {
  background: string;
  foreground: string;
  primary: string;
  accent: string;
  sidebar: string;
  card: string;
  border: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  shortName: string;
  description: string;
  mode: ThemeMode;
  category: ThemeCategory;
  collection: ThemeCollection;
  density: ThemeDensity;
  radiusLabel: string;
  elevationLabel: string;
  typographyLabel: string;
  characteristics: readonly string[];
  tags: readonly string[];
  preview: ThemePreviewPalette;
}

export interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  themes: readonly ThemeDefinition[];
  activeTheme: ThemeDefinition;
  resetTheme: () => void;
}
