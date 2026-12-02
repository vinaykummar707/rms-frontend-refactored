# Multi-Theme Architecture — Navitronix RMS

## 1. Overview

The multi-theme system delivers **16 complete visual design personalities** organized into **6 collections** (`Signature`, `Professional`, `Expressive`, `Natural`, `Technical`, `Luxury`) on top of a single React component tree and `shadcn/ui` (`base-nova` + `@base-ui/react`) foundation. See [THEME-CATALOG.md](file:///c:/Users/sradh/exes/rms-frontend-refactored/THEME-CATALOG.md) for the full 16-theme matrix.

| Signature Theme ID | Display Name | Mode | Density | Radius | Navigation |
|---|---|---|---|---|---|
| `premium-enterprise` | Premium Enterprise *(Default)* | Light | Balanced | `8px` (`0.5rem`) | Deep Teal (`#134E4A`) |
| `vivid-saas` | Vivid Modern SaaS | Light | Comfortable | `11.2px` (`0.7rem`) | Crisp White (`#FFFFFF`) |
| `rich-automotive` | Rich Automotive | Light | Compact | `5px` (`0.3125rem`) | Petrol Teal (`#042F2E`) |
| `dark-premium` | Dark Premium | Dark | Balanced | `8px` (`0.5rem`) | Obsidian Teal (`#071B1A`) |

Plus 12 additional themes across 5 collections (`ocean-blue`, `nordic-frost`, `royal-amethyst`, `solar-amber`, `rose-quartz`, `electric-cobalt`, `forest-sage`, `terracotta-studio`, `graphite-pro`, `cyber-indigo`, `champagne-luxe`, `midnight-aurora`). Theme switching is driven entirely by CSS custom properties under `[data-theme="<id>"]` combined with Tailwind CSS v4 `@theme inline` utility mappings. No pages, routes, or `shadcn/ui` primitives are duplicated, and theme switches never trigger route remounts or data refetches.

---

## 2. Folder Structure

- **Theme Core (`src/lib/theme/`)**:
  - `theme.types.ts` — `ThemeId`, `ThemeMode`, `ThemeDensity`, `ThemeCategory`, `ThemeCollection`, `ThemeDefinition`, `ThemeContextValue`.
  - `theme.constants.ts` — `THEME_STORAGE_KEY` (`"navitronix-rms-theme"`), `LEGACY_THEME_STORAGE_KEY` (`"theme"`), `DEFAULT_THEME_ID` (`"premium-enterprise"`), `VALID_THEME_IDS` (16 IDs), `THEME_COLLECTIONS_ORDER`, `THEME_CATEGORIES_ORDER`.
  - `theme.registry.ts` — Central `THEME_REGISTRY` (16 presets) and `THEME_MAP` metadata & preview definitions.
  - `theme.storage.ts` — Exception-safe `localStorage` read/write/clear helpers and legacy `"light" | "dark" | "system"` migration.
  - `theme.utils.ts` — `applyThemeToDocument()`, `filterThemes()`, and transition suppression helper.
- **Stylesheets (`src/styles/`)**:
  - `tokens.css` — Tailwind v4 `@theme inline` bindings for standard `shadcn/ui` and extended surface/brand/status tokens.
  - `themes/*.css` — 16 modular theme stylesheets imported via `themes/index.css`.
  - `globals.css` — Base layer, utilities (`shadow-surface`, `shadow-elevated`, `bg-brand-gradient`), and `prefers-reduced-motion` rules.
  - `src/index.css` — Entry CSS import (`@import "./styles/globals.css"`).
- **Provider, Hook & UI (`src/hooks/` & `src/components/theme/`)**:
  - `src/hooks/use-theme.ts` — `ThemeProviderContext` and `useTheme()`.
  - `src/components/theme/theme-provider.tsx` — React Context provider with storage persistence, cross-tab `storage` event sync, and `d` shortcut light/dark toggle.
  - `src/components/theme-provider.tsx` — Backwards-compatible re-export.
  - `src/components/theme/theme-switcher.tsx` — Scrollable collection-grouped quick theme dropdown in `AppHeader` and `LoginPage` with scoped `data-theme` swatches.
  - `src/components/theme/theme-selector.tsx` & `theme-preview-card.tsx` — Searchable, mode/category-filterable Appearance Settings dialog displaying 16 scoped live-token miniature preview cards, a tabbed `ThemeComponentPreview`, and Reset to Default.
  - `src/components/theme/theme-component-preview.tsx` — Live sandbox using real `shadcn/ui` components.

---

## 3. Root Initialization & Zero-FOUC Strategy

To prevent any flash of unstyled or wrong theme content (especially when `dark-premium` is active):
1. `index.html` includes a tiny synchronous inline script in `<head>` before `/src/main.tsx` loads.
2. It safely reads `localStorage.getItem("navitronix-rms-theme")` (falling back to migrating legacy `"theme"` = `"dark"` / `"light"` / `"system"`).
3. Before first browser paint, it sets:
   - `document.documentElement.setAttribute("data-theme", themeId)`
   - `.light` or `.dark` on `document.documentElement.classList`
   - `document.documentElement.style.colorScheme = mode`

---

## 4. Dark Mode Synchronization & Performance

- **Root synchronization**: `dark-premium` applies both `data-theme="dark-premium"` and the `.dark` class (plus `color-scheme: dark`) so `@custom-variant dark (&:is(.dark *))` and browser scrollbars/form controls align seamlessly.
- **Migration**: Existing users with legacy `localStorage.theme = "dark"` automatically migrate to `dark-premium`; `"light"` migrates to `premium-enterprise`; `"system"` checks `prefers-color-scheme: dark`.
- **Performance**: Only consumers of `useTheme()` re-render on theme selection; all component restyling occurs via CSS variable resolution on `document.documentElement`, with a two-frame transition guard (`disableTransitionOnChange`) preventing property smear during switches.
