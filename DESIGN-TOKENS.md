# Design Tokens Reference — Navitronix RMS

All application colors, surfaces, radii, shadows, and densities originate in `src/styles/themes/*.css` and map into Tailwind utilities in `src/styles/tokens.css`. Feature and page components must **only** use semantic utility classes (`bg-card`, `text-foreground`, `bg-brand-subtle`, etc.) rather than palette-specific classes or hex values.

---

## 1. Standard `shadcn/ui` Semantic Tokens

| Token (`--*`) | Tailwind Utility Example | Purpose |
|---|---|---|
| `--background` / `--foreground` | `bg-background text-foreground` | App viewport canvas & primary body text; light presets use a restrained tint so elevated cards and dialogs stay distinct |
| `--card` / `--card-foreground` | `bg-card text-card-foreground` | Standard content card & table container surface |
| `--popover` / `--popover-foreground` | `bg-popover text-popover-foreground` | Floating menus, selects, dialogs, popovers |
| `--primary` / `--primary-foreground` | `bg-primary text-primary-foreground` | Primary teal brand CTA & high-emphasis active controls |
| `--secondary` / `--secondary-foreground` | `bg-secondary text-secondary-foreground` | Secondary supporting surfaces & pill badges |
| `--muted` / `--muted-foreground` | `bg-muted text-muted-foreground` | Subtle recessed containers & secondary metadata text |
| `--accent` / `--accent-foreground` | `bg-accent text-accent-foreground` | Accent highlights |
| `--destructive` / `--destructive-foreground` | `bg-destructive text-destructive-foreground` | Destructive buttons & error text |
| `--border`, `--input`, `--ring` | `border-border`, `border-input`, `ring-ring` | Decorative dividers, control outlines, and focus indicators. Use surface tokens for field fills, not `--input`. |
| `--sidebar*` | `bg-sidebar text-sidebar-foreground` | App shell navigation rail & active item states |
| `--chart-1` .. `--chart-5` | `var(--chart-1)` | Coordinated 5-color series palette (Teal, Cyan, Emerald, Amber, Violet) |

---

## 2. Extended Surface & Brand Tokens

| Token (`--*`) | Tailwind Class | Semantic Role |
|---|---|---|
| `--surface` | `bg-surface` | Clean secondary container surface |
| `--surface-raised` | `bg-surface-raised` | High-elevation cards & modals |
| `--surface-sunken` | `bg-surface-sunken` | Table headers (`TableHeader`), login canvas, recessed wells |
| `--surface-tinted` | `bg-surface-tinted` | Low-tint highlights, empty states, and grouped content. Reserve stronger accent colors for selection and actions. |
| `--surface-brand` / `--surface-brand-foreground` | `bg-surface-brand text-surface-brand-foreground` | Deep brand featured KPI cards (`StatCard featured`) |
| `--surface-hover` | `hover:bg-surface-hover` | Interactive row / control hover state |
| `--surface-selected` / `--surface-selected-foreground` | `bg-surface-selected text-surface-selected-foreground` | Selected table rows & org selector highlight |
| `--surface-overlay` | `bg-surface-overlay` | Modal / Sheet / AlertDialog backdrop scrim |
| `--brand-subtle` / `--brand-subtle-foreground` | `bg-brand-subtle text-brand-subtle-foreground` | Soft brand buttons (`variant="soft"`), `brand` badges, icon plinths |
| `--brand-emphasis` / `--brand-emphasis-foreground` | `hover:bg-brand-emphasis` | Primary CTA hover & pressed states |
| `--brand-border` | `border-brand-border` | Tinted borders on featured cards, icon plinths, hover frames |

---

## 3. Semantic Status Tokens

| Status | Primary Tokens | Subtle Container Tokens |
|---|---|---|
| **Success** | `--success`, `--success-foreground` | `--success-subtle`, `--success-subtle-foreground` |
| **Warning** | `--warning`, `--warning-foreground` | `--warning-subtle`, `--warning-subtle-foreground` |
| **Info** | `--info`, `--info-foreground` | `--info-subtle`, `--info-subtle-foreground` |
| **Destructive** | `--destructive`, `--destructive-foreground` | `--destructive-subtle`, `--destructive-subtle-foreground` |

---

## 4. Layout, Radius, Typography & Elevation Tokens

Each of the **16 themes** defines bespoke values for density, border radius, heading weight/tracking, and surface elevation. See [THEME-CATALOG.md](file:///c:/Users/sradh/exes/rms-frontend-refactored/THEME-CATALOG.md) for the full 16-theme breakdown across collections.

| Token (`--*`) | Consumed By | Signature Examples (`Enterprise` / `Vivid` / `Automotive` / `Dark`) | Extended Range Across All 16 Themes |
|---|---|---|---|
| `--radius` | Border radii (`rounded-lg`, `rounded-xl`, etc.) | `0.5rem` / `0.7rem` / `0.3125rem` / `0.5rem` | `0.25rem` (`4px`, Nordic/Graphite) to `0.75rem` (`12px`, Rose Quartz) |
| `--page-padding` | `AppShell` `<main>` container | `1.5rem` / `1.75rem` / `1.125rem` / `1.5rem` | `1.125rem` compact to `1.75rem` comfortable |
| `--section-gap` | `PageContainer` vertical rhythm | `1.375rem` / `1.625rem` / `1rem` / `1.375rem` | `1rem` compact to `1.625rem` comfortable |
| `--table-cell-y` | `TableCell` vertical density | `0.625rem` / `0.7rem` / `0.475rem` / `0.625rem` | `0.475rem` compact to `0.75rem` comfortable |
| `--shadow-surface` | Standard `Card`, `Table` containers | Restrained slate / Teal-glow / Crisp `1px` / Dark rim | Flat architectural, soft glow, or layered dark rim |
| `--shadow-elevated` | Modals, `elevated`/`interactive` Cards | Soft / Expressive / Crisp / Deep dark rim | Tailored per collection |

---

## 5. WCAG 2.2 AA Accessibility Notes

- **Automated Enforcement**: [Theme contrast tests](./src/lib/theme/__tests__/theme.test.ts) verify `>= 4.5:1` for shared text/surface pairs and `>= 3:1` for opaque input borders and focus indicators on common surfaces across all 28 presets. Light canvas tint is capped at a 12-point spread between sRGB channels; stronger hues belong on accents, not the full page.
- **Text on tints**: Pair `bg-*-subtle` status surfaces with their matching `text-*-subtle-foreground`. Use `text-muted-foreground` or `text-sidebar-foreground` at full opacity for readable secondary text instead of fading it again.
- **Vivid Modern SaaS**: Uses `#0B8479` primary, `#047857` success, and `#0369A1` info (`>4.5:1` with `#FFFFFF`), while preserving vibrant `#14B8A6` for accents and focus rings.
- **Semantic Status Distinction**: Hue-adjacent themes preserve clear color differentiation between primary brand CTAs and status indicators (e.g., `solar-amber` `#B45309` primary vs `#C2410C` warning; `forest-sage` `#38734F` primary vs `#047857` success; `rose-quartz` `#BE185D` primary vs `#C81E1E` destructive; `ocean-blue` `#0369A1` primary vs `#0F766E` info).
- **Dark Modes (`dark-premium`, `graphite-pro`, `cyber-indigo`, `midnight-aurora`)**: All sync `.dark` + `color-scheme: dark` on `:root` and enforce `>= 4.5:1` foreground contrast.
- **Hardware Exception**: Signboard LED simulation pixels (`#ffbf00`, `#ff2222`, `#141414`, and `bg-black` hardware bezel inside `DisplayEditor` / `RouteCreationLayout`) represent physical LED hardware displays and remain invariant across themes.
