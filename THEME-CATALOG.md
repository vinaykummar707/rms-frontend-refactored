# Theme Catalog — Navitronix RMS

Navitronix RMS ships **16 curated, accessible design personalities** organized into **6 curated collections** (`Signature`, `Professional`, `Expressive`, `Natural`, `Technical`, and `Luxury`). Every theme maps to the unified CSS variable contract in [src/styles/tokens.css](file:///c:/Users/sradh/exes/rms-frontend-refactored/src/styles/tokens.css) and adapts the single `shadcn/ui` (`base-nova`) component tree without duplicating JSX or routes.

---

## Collection Overview

| Collection | Themes | Modes | Focus |
|---|---|---|---|
| **Signature** | `premium-enterprise`, `vivid-saas`, `rich-automotive`, `dark-premium` | 3 Light, 1 Dark | Core teal brand identities and original defaults |
| **Professional** | `ocean-blue`, `nordic-frost` | 2 Light | Calm analytics, executive clarity, minimal Nordic precision |
| **Expressive** | `royal-amethyst`, `solar-amber`, `rose-quartz`, `electric-cobalt` | 4 Light | Distinct brand personalities across violet, amber, rose, and cobalt |
| **Natural** | `forest-sage`, `terracotta-studio` | 2 Light | Botanical sage and editorial warm terracotta palettes |
| **Technical** | `graphite-pro`, `cyber-indigo` | 2 Dark | High-density dark cockpits for monochrome steel & telemetry UIs |
| **Luxury** | `champagne-luxe`, `midnight-aurora` | 1 Light, 1 Dark | Understated champagne-bronze editorial and aurora twilight depth |

---

## Complete 16-Theme Reference Matrix

| Theme ID | Display Name | Collection | Category | Mode | Density | Radius | Elevation | Typography | Canvas | Sidebar | Primary |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `premium-enterprise` | Premium Enterprise *(Default)* | Signature | Professional | Light | Balanced | `8px` (`0.5rem`) | Restrained | Professional | `#F5F9F8` | `#134E4A` | `#0F766E` |
| `vivid-saas` | Vivid Modern SaaS | Signature | Expressive | Light | Comfortable | `11.2px` (`0.7rem`) | Soft | Expressive | `#F0FDFA` | `#FFFFFF` | `#0B8479` |
| `rich-automotive` | Rich Automotive | Signature | Technical | Light | Compact | `5px` (`0.3125rem`) | Minimal | Technical | `#E9F3F1` | `#042F2E` | `#0F766E` |
| `dark-premium` | Dark Premium | Signature | Luxury | Dark | Balanced | `8px` (`0.5rem`) | Subtle | Refined | `#102322` | `#071B1A` | `#14B8A6` |
| `ocean-blue` | Ocean Blue | Professional | Professional | Light | Balanced | `8px` (`0.5rem`) | Restrained | Professional | `#EFF6FC` | `#0C3456` | `#0369A1` |
| `nordic-frost` | Nordic Frost | Professional | Minimal | Light | Balanced | `4px` (`0.25rem`) | Minimal | Architectural | `#EDF2F6` | `#F8FAFC` | `#456B8A` |
| `royal-amethyst` | Royal Amethyst | Expressive | Expressive | Light | Comfortable | `10px` (`0.625rem`) | Soft | Expressive | `#F7F3FF` | `#35205E` | `#7C3AED` |
| `solar-amber` | Solar Amber | Expressive | Expressive | Light | Balanced | `8px` (`0.5rem`) | Moderate | Confident | `#FFFAEB` | `#422D16` | `#B45309` |
| `rose-quartz` | Rose Quartz | Expressive | Expressive | Light | Comfortable | `12px` (`0.75rem`) | Soft | Elegant | `#FFF1F5` | `#6B2445` | `#BE185D` |
| `electric-cobalt` | Electric Cobalt | Expressive | Expressive | Light | Compact | `6px` (`0.375rem`) | Moderate | Bold | `#EFF4FF` | `#172554` | `#1D4ED8` |
| `forest-sage` | Forest & Sage | Natural | Natural | Light | Comfortable | `10px` (`0.625rem`) | Gentle | Humanist | `#F2F6EF` | `#233F30` | `#38734F` |
| `terracotta-studio` | Terracotta Studio | Natural | Natural | Light | Comfortable | `8px` (`0.5rem`) | Natural | Editorial | `#FAF2E9` | `#653E30` | `#B45335` |
| `graphite-pro` | Graphite Pro | Technical | Technical | Dark | Compact | `4px` (`0.25rem`) | Minimal | Technical | `#181A1E` | `#101114` | `#D4D4D8` |
| `cyber-indigo` | Cyber Indigo | Technical | Technical | Dark | Compact | `6px` (`0.375rem`) | Layered | Technical | `#111329` | `#090B1C` | `#818CF8` |
| `champagne-luxe` | Champagne Luxe | Luxury | Luxury | Light | Balanced | `6px` (`0.375rem`) | Restrained | Refined | `#F7F3EA` | `#302B23` | `#7D602E` |
| `midnight-aurora` | Midnight Aurora | Luxury | Luxury | Dark | Balanced | `10px` (`0.625rem`) | Layered | Contemporary | `#101A2C` | `#0A1120` | `#2DD4BF` |

---

## Semantic Separation & Accessibility Guarantees

Every theme stylesheet is automatically verified in [theme.test.ts](file:///c:/Users/sradh/exes/rms-frontend-refactored/src/lib/theme/__tests__/theme.test.ts) for:

1. **Full 70+ Token Parity**: All standard `shadcn/ui` tokens, extended surfaces (`--surface-*`), brand accents (`--brand-*`), semantic statuses (`--success*`, `--warning*`, `--info*`, `--destructive*`), chart series (`--chart-1..5`), sidebar tokens, typography, density, radius, and shadows are defined on every `[data-theme="<id>"]` selector.
2. **WCAG 2.2 AA Contrast (`>= 4.5:1`)**: Tested programmatically across 17 foreground/background color pairings per theme (`16 × 17 = 272` automated contrast checks), including:
   - `ocean-blue`: primary blue (`#0369A1`) separated from teal info (`#0F766E`).
   - `forest-sage`: pine primary (`#38734F`) separated from vibrant emerald success (`#047857`).
   - `solar-amber`: gold-amber primary (`#B45309`) separated from burnt orange warning (`#C2410C`).
   - `rose-quartz`: deep rose primary (`#BE185D`) separated from crimson destructive (`#C81E1E`).
   - `champagne-luxe`: warm bronze-gold primary (`#7D602E`, `>=5.5:1` with `#FFFFFF`).
3. **Scoped Zero-Pollution Previews**: Both `ThemePreviewCard` and `ThemeSwitcher` render miniature layout/swatch thumbnails inside isolated `data-theme={definition.id}` containers using live CSS tokens rather than mutating `document.documentElement`.

---

## Adding a New Theme Preset

1. Add the theme slug to `ThemeId` in `src/lib/theme/theme.types.ts` and `VALID_THEME_IDS` in `src/lib/theme/theme.constants.ts`.
2. Add the metadata entry in `THEME_REGISTRY` (`src/lib/theme/theme.registry.ts`) with category, collection, tags, density, elevation, typography, and preview colors.
3. Create `src/styles/themes/<theme-id>.css` implementing the complete `[data-theme="<theme-id>"]` variable contract and import it in `src/styles/themes/index.css`.
4. Register `"<theme-id>": "light" | "dark"` inside `THEME_MODES` in `index.html`.
5. Run `pnpm vitest run src/lib/theme/__tests__/theme.test.ts` to verify token parity, bootstrap sync, and WCAG AA contrast across all pairs.
