import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveOrganizationTheme } from "@/components/theme/OrganizationThemeSync";
import {
  DEFAULT_THEME_ID,
  LEGACY_THEME_STORAGE_KEY,
  THEME_ATTRIBUTE,
  THEME_CATEGORIES_ORDER,
  THEME_COLLECTIONS_ORDER,
  THEME_STORAGE_KEY,
  VALID_THEME_IDS,
} from "../theme.constants";
import { THEME_MAP, THEME_REGISTRY } from "../theme.registry";
import {
  clearStoredTheme,
  isValidThemeId,
  migrateLegacyThemeValue,
  readStoredTheme,
  writeStoredTheme,
} from "../theme.storage";
import {
  applyThemeToDocument,
  filterThemes,
  getThemeDefinition,
} from "../theme.utils";

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function createMockRootElement() {
  const attrs = new Map<string, string>();
  const classes = new Set<string>(["light"]);

  return {
    attrs,
    classes,
    style: { colorScheme: "" } as CSSStyleDeclaration,
    classList: {
      add(...tokens: string[]) {
        tokens.forEach((t) => classes.add(t));
      },
      remove(...tokens: string[]) {
        tokens.forEach((t) => classes.delete(t));
      },
    },
    setAttribute(name: string, value: string) {
      attrs.set(name, value);
    },
    getAttribute(name: string) {
      return attrs.get(name) ?? null;
    },
  };
}

function parseCssTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const matches = css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi);
  for (const match of matches) {
    tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const linearize = (channel: number) =>
    channel <= 0.04045
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);

  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbDistance(hexA: string, hexB: string): number {
  const parse = (hex: string) => {
    const clean = hex.replace("#", "");
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

describe("Multi-Theme Registry & Validation", () => {
  it("registers all 28 curated theme presets with complete metadata and collection coverage", () => {
    expect(VALID_THEME_IDS).toEqual([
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
    ]);
    expect(THEME_REGISTRY).toHaveLength(28);

    const collectionCounts = new Map<string, number>();

    for (const def of THEME_REGISTRY) {
      expect(THEME_MAP[def.id]).toEqual(def);
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(0);
      expect(["light", "dark"]).toContain(def.mode);
      expect(THEME_CATEGORIES_ORDER).toContain(def.category);
      expect(THEME_COLLECTIONS_ORDER).toContain(def.collection);
      expect(def.tags.length).toBeGreaterThan(0);
      expect(def.elevationLabel.length).toBeGreaterThan(0);
      expect(def.typographyLabel.length).toBeGreaterThan(0);
      expect(def.preview.background).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(def.preview.primary).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(def.preview.sidebar).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(def.preview.accent).toMatch(/^#[0-9A-Fa-f]{6}$/);

      collectionCounts.set(
        def.collection,
        (collectionCounts.get(def.collection) ?? 0) + 1
      );
    }

    expect(collectionCounts.get("Signature")).toBe(4);
    expect(collectionCounts.get("Professional")).toBe(2);
    expect(collectionCounts.get("Expressive")).toBe(8);
    expect(collectionCounts.get("Natural")).toBe(2);
    expect(collectionCounts.get("Technical")).toBe(10);
    expect(collectionCounts.get("Luxury")).toBe(2);

    for (const themeId of VALID_THEME_IDS) {
      expect(isValidThemeId(themeId)).toBe(true);
    }
    expect(isValidThemeId("invalid-theme")).toBe(false);
    expect(isValidThemeId(null)).toBe(false);
  });

  it("filters themes accurately by search query, appearance mode, and category", () => {
    expect(filterThemes(THEME_REGISTRY, {})).toHaveLength(28);

    const lightThemes = filterThemes(THEME_REGISTRY, { mode: "light" });
    expect(lightThemes).toHaveLength(18);
    expect(lightThemes.every((t) => t.mode === "light")).toBe(true);

    const darkThemes = filterThemes(THEME_REGISTRY, { mode: "dark" });
    expect(darkThemes.map((t) => t.id)).toEqual([
      "dark-premium",
      "graphite-pro",
      "cyber-indigo",
      "neon-volt",
      "neon-volt-teal",
      "neon-volt-soft",
      "indigo-volt-soft",
      "ember-studio",
      "hostinger-dark",
      "midnight-aurora",
    ]);

    const technicalThemes = filterThemes(THEME_REGISTRY, {
      category: "Technical",
    });
    expect(technicalThemes.map((t) => t.id)).toEqual([
      "rich-automotive",
      "graphite-pro",
      "cyber-indigo",
      "neon-volt",
      "neon-volt-light",
      "neon-volt-teal",
      "neon-volt-teal-light",
      "neon-volt-soft",
      "neon-volt-soft-light",
      "indigo-volt-soft",
      "indigo-volt-soft-light",
    ]);

    const indigoMatches = filterThemes(THEME_REGISTRY, { query: "indigo" });
    expect(indigoMatches.some((t) => t.id === "cyber-indigo")).toBe(true);

    const botanicalMatches = filterThemes(THEME_REGISTRY, {
      query: "botanical",
    });
    expect(botanicalMatches.map((t) => t.id)).toEqual(["forest-sage"]);

    const combined = filterThemes(THEME_REGISTRY, {
      mode: "dark",
      category: "Luxury",
      query: "aurora",
    });
    expect(combined.map((t) => t.id)).toEqual(["midnight-aurora"]);

    expect(
      filterThemes(THEME_REGISTRY, { query: "nonexistent-theme-query" })
    ).toHaveLength(0);
  });
});

describe("Theme Storage Persistence & Migration", () => {
  it("falls back to default theme when storage is empty or contains invalid values", () => {
    expect(readStoredTheme(createMemoryStorage())).toBe("premium-enterprise");
    expect(
      readStoredTheme(createMemoryStorage({ [THEME_STORAGE_KEY]: "nonexistent" }))
    ).toBe("premium-enterprise");
  });

  it("restores valid original and new theme presets and persists updates cleanly", () => {
    const storage = createMemoryStorage();

    for (const id of [
      "rich-automotive",
      "dark-premium",
      "ocean-blue",
      "cyber-indigo",
      "champagne-luxe",
      "midnight-aurora",
    ] as const) {
      expect(writeStoredTheme(id, storage)).toBe(true);
      expect(readStoredTheme(storage)).toBe(id);
    }

    expect(clearStoredTheme(storage)).toBe(true);
    expect(readStoredTheme(storage)).toBe("premium-enterprise");
  });

  it("migrates legacy light/dark saved theme preferences cleanly", () => {
    expect(migrateLegacyThemeValue("dark")).toBe("dark-premium");
    expect(migrateLegacyThemeValue("light")).toBe("premium-enterprise");
    expect(migrateLegacyThemeValue("unknown")).toBeNull();

    const legacyDarkStorage = createMemoryStorage({
      [LEGACY_THEME_STORAGE_KEY]: "dark",
    });
    expect(readStoredTheme(legacyDarkStorage)).toBe("dark-premium");
  });

  it("handles unavailable or throwing localStorage without crashing", () => {
    const throwingStorage: Storage = {
      length: 0,
      clear() {
        throw new Error("Blocked");
      },
      getItem() {
        throw new Error("Blocked");
      },
      key() {
        return null;
      },
      removeItem() {
        throw new Error("Blocked");
      },
      setItem() {
        throw new Error("Blocked");
      },
    };

    expect(readStoredTheme(throwingStorage)).toBe("premium-enterprise");
    expect(writeStoredTheme("vivid-saas", throwingStorage)).toBe(false);
    expect(clearStoredTheme(throwingStorage)).toBe(false);
  });
});

describe("Document Theme Application & Dark Mode Sync", () => {
  it("synchronizes data-theme, light/dark root classes, and colorScheme across all 28 themes", () => {
    const root = createMockRootElement();

    for (const def of THEME_REGISTRY) {
      applyThemeToDocument(def.id, {
        disableTransitionOnChange: false,
        root: root as unknown as HTMLElement,
      });
      expect(root.getAttribute(THEME_ATTRIBUTE)).toBe(def.id);
      expect(root.classes.has(def.mode)).toBe(true);
      expect(root.classes.has(def.mode === "dark" ? "light" : "dark")).toBe(
        false
      );
      expect(root.style.colorScheme).toBe(def.mode);
    }
  });

  it("falls back to default definition if an unknown theme id is passed at runtime", () => {
    // @ts-expect-error runtime guard verification
    const def = getThemeDefinition("unknown-id");
    expect(def.id).toBe(DEFAULT_THEME_ID);
  });
});

describe("Theme Stylesheets, Contrast & Anti-Flash Bootstrap Parity", () => {
  const REQUIRED_VARS = [
    "--background",
    "--foreground",
    "--card",
    "--card-foreground",
    "--popover",
    "--popover-foreground",
    "--primary",
    "--primary-foreground",
    "--secondary",
    "--secondary-foreground",
    "--muted",
    "--muted-foreground",
    "--accent",
    "--accent-foreground",
    "--destructive",
    "--destructive-foreground",
    "--border",
    "--input",
    "--ring",
    "--surface",
    "--surface-raised",
    "--surface-sunken",
    "--surface-tinted",
    "--surface-brand",
    "--surface-brand-foreground",
    "--surface-hover",
    "--surface-selected",
    "--surface-selected-foreground",
    "--surface-overlay",
    "--brand",
    "--brand-foreground",
    "--brand-text",
    "--brand-subtle",
    "--brand-subtle-foreground",
    "--brand-emphasis",
    "--brand-emphasis-foreground",
    "--brand-border",
    "--success",
    "--success-foreground",
    "--success-subtle",
    "--success-subtle-foreground",
    "--warning",
    "--warning-foreground",
    "--warning-subtle",
    "--warning-subtle-foreground",
    "--info",
    "--info-foreground",
    "--info-subtle",
    "--info-subtle-foreground",
    "--destructive-subtle",
    "--destructive-subtle-foreground",
    "--chart-1",
    "--chart-2",
    "--chart-3",
    "--chart-4",
    "--chart-5",
    "--sidebar",
    "--sidebar-foreground",
    "--sidebar-primary",
    "--sidebar-primary-foreground",
    "--sidebar-accent",
    "--sidebar-accent-foreground",
    "--sidebar-border",
    "--sidebar-ring",
    "--radius",
    "--page-padding",
    "--section-gap",
    "--card-padding",
    "--table-cell-y",
    "--font-weight-heading",
    "--letter-spacing-heading",
    "--transition-fast",
    "--shadow-color",
    "--shadow-surface",
    "--shadow-elevated",
  ];

  const WCAG_AA_PAIRS: ReadonlyArray<readonly [string, string]> = [
    ["--foreground", "--background"],
    ["--card-foreground", "--card"],
    ["--popover-foreground", "--popover"],
    ["--primary-foreground", "--primary"],
    ["--brand-emphasis-foreground", "--brand-emphasis"],
    ["--secondary-foreground", "--secondary"],
    ["--accent-foreground", "--accent"],
    ["--muted-foreground", "--muted"],
    ["--muted-foreground", "--background"],
    ["--muted-foreground", "--card"],
    ["--muted-foreground", "--popover"],
    ["--muted-foreground", "--surface-sunken"],
    ["--muted-foreground", "--surface-tinted"],
    ["--muted-foreground", "--surface-selected"],
    ["--destructive-foreground", "--destructive"],
    ["--brand-subtle-foreground", "--brand-subtle"],
    ["--brand-subtle-foreground", "--card"],
    ["--brand-subtle-foreground", "--background"],
    ["--brand-subtle-foreground", "--surface-tinted"],
    ["--brand-text", "--background"],
    ["--brand-text", "--card"],
    ["--brand-text", "--popover"],
    ["--brand-text", "--surface-tinted"],
    ["--brand-text", "--surface-selected"],
    ["--sidebar-foreground", "--sidebar"],
    ["--sidebar-primary-foreground", "--sidebar-primary"],
    ["--sidebar-accent-foreground", "--sidebar-accent"],
    ["--surface-selected-foreground", "--surface-selected"],
    ["--success-foreground", "--success"],
    ["--warning-foreground", "--warning"],
    ["--info-foreground", "--info"],
    ["--success-subtle-foreground", "--success-subtle"],
    ["--warning-subtle-foreground", "--warning-subtle"],
    ["--info-subtle-foreground", "--info-subtle"],
    ["--destructive-subtle-foreground", "--destructive-subtle"],
  ];

  const CONTROL_SURFACES = [
    "--background", "--card", "--popover", "--muted", "--surface-sunken",
    "--surface-tinted", "--surface-hover",
  ];

  it("defines the complete token contract and passes shared text and control contrast across all 28 themes", () => {
    const themesDir = path.resolve(import.meta.dirname, "../../../styles/themes");
    const contrastFailures: string[] = [];

    for (const def of THEME_REGISTRY) {
      const css = fs.readFileSync(path.join(themesDir, `${def.id}.css`), "utf8");
      expect(css).toContain(`[data-theme="${def.id}"]`);

      const tokens = parseCssTokens(css);
      for (const token of REQUIRED_VARS) {
        expect(tokens.has(token), `${def.id} missing ${token}`).toBe(true);
      }

      for (const [fgToken, bgToken] of WCAG_AA_PAIRS) {
        const fg = tokens.get(fgToken) ?? "";
        const bg = tokens.get(bgToken) ?? "";
        expect(fg, `${def.id} ${fgToken} must be hex`).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(bg, `${def.id} ${bgToken} must be hex`).toMatch(/^#[0-9A-Fa-f]{6}$/);
        const ratio = contrastRatio(fg, bg);
        if (ratio < 4.5) {
          contrastFailures.push(
            `${def.id}: ${fgToken} (${fg}) on ${bgToken} (${bg}) contrast ${ratio.toFixed(2)} < 4.5`
          );
        }
      }

      for (const indicator of ["--input", "--ring"]) {
        const color = tokens.get(indicator) ?? "";
        expect(color, `${def.id} ${indicator} must be hex`).toMatch(/^#[0-9A-Fa-f]{6}$/);
        for (const surface of CONTROL_SURFACES) {
          const ratio = contrastRatio(color, tokens.get(surface) ?? "");
          if (!(ratio >= 3)) {
            contrastFailures.push(`${def.id}: ${indicator} on ${surface} contrast ${ratio.toFixed(2)} < 3`);
          }
        }
      }

      expect(def.preview.background).toBe(tokens.get("--background"));
      expect(def.preview.card).toBe(tokens.get("--card"));
      expect(def.preview.border).toBe(tokens.get("--border"));
      expect(def.preview.accent).toBe(tokens.get("--accent"));

      // Enforce explicit native color-scheme parity across all 28 themes
      expect(css, `${def.id} must declare color-scheme: ${def.mode}`).toMatch(
        new RegExp(`color-scheme\\s*:\\s*${def.mode}\\s*;`)
      );

      // Enforce surface separation & non-colliding selection vs badge fills
      const bgCardDist = rgbDistance(
        tokens.get("--background") ?? "",
        tokens.get("--card") ?? ""
      );
      expect(
        bgCardDist,
        `${def.id}: --background vs --card separation (${bgCardDist.toFixed(1)})`
      ).toBeGreaterThanOrEqual(10);

      const selBadgeDist = rgbDistance(
        tokens.get("--surface-selected") ?? "",
        tokens.get("--brand-subtle") ?? ""
      );
      expect(
        selBadgeDist,
        `${def.id}: --surface-selected vs --brand-subtle collision (${selBadgeDist.toFixed(1)})`
      ).toBeGreaterThanOrEqual(14);

      const cardTintDist = rgbDistance(
        tokens.get("--card") ?? "",
        tokens.get("--surface-tinted") ?? ""
      );
      expect(
        cardTintDist,
        `${def.id}: --card vs --surface-tinted separation (${cardTintDist.toFixed(1)})`
      ).toBeGreaterThanOrEqual(6);

      if (def.mode === "light") {
        const canvas = def.preview.background;
        const channels = [1, 3, 5].map((start) => parseInt(canvas.slice(start, start + 2), 16));
        expect(Math.max(...channels) - Math.min(...channels), `${def.id} canvas tint`).toBeLessThanOrEqual(12);
      }
    }

    expect(contrastFailures).toEqual([]);
  });

  it("imports every theme stylesheet inside src/styles/themes/index.css", () => {
    const indexPath = path.resolve(
      import.meta.dirname,
      "../../../styles/themes/index.css"
    );
    const indexCss = fs.readFileSync(indexPath, "utf8");

    for (const themeId of VALID_THEME_IDS) {
      expect(indexCss).toContain(`@import "./${themeId}.css";`);
    }
  });

  it("keeps index.html early theme bootstrap aligned with storage keys and all 28 theme modes", () => {
    const htmlPath = path.resolve(import.meta.dirname, "../../../../index.html");
    const html = fs.readFileSync(htmlPath, "utf8");
    expect(html).toContain(THEME_STORAGE_KEY);
    expect(html).toContain(LEGACY_THEME_STORAGE_KEY);
    for (const def of THEME_REGISTRY) {
      expect(html).toContain(`"${def.id}": "${def.mode}"`);
    }
  });

  it("resolves valid organization default_theme values and ignores null/unknown values", () => {
    expect(resolveOrganizationTheme("ocean-blue")).toBe("ocean-blue");
    expect(resolveOrganizationTheme("midnight-aurora")).toBe("midnight-aurora");
    expect(resolveOrganizationTheme("mtn-south-africa")).toBe("mtn-south-africa");
    expect(resolveOrganizationTheme("neon-volt")).toBe("neon-volt");
    expect(resolveOrganizationTheme("neon-volt-light")).toBe("neon-volt-light");
    expect(resolveOrganizationTheme("neon-volt-teal")).toBe("neon-volt-teal");
    expect(resolveOrganizationTheme("neon-volt-teal-light")).toBe("neon-volt-teal-light");
    expect(resolveOrganizationTheme("ember-studio")).toBe("ember-studio");
    expect(resolveOrganizationTheme("neon-volt-soft")).toBe("neon-volt-soft");
    expect(resolveOrganizationTheme("neon-volt-soft-light")).toBe("neon-volt-soft-light");
    expect(resolveOrganizationTheme("indigo-volt-soft")).toBe("indigo-volt-soft");
    expect(resolveOrganizationTheme("indigo-volt-soft-light")).toBe("indigo-volt-soft-light");
    expect(resolveOrganizationTheme(null)).toBeNull();
    expect(resolveOrganizationTheme(undefined)).toBeNull();
    expect(resolveOrganizationTheme("not-a-theme")).toBeNull();
  });
});
