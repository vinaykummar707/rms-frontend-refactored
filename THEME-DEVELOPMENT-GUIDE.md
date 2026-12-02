# Theme Development Guide — Navitronix RMS

## 1. Adding a New Theme

Thanks to the centralized registry and CSS variable architecture, adding a 5th theme requires no edits to pages or `shadcn/ui` primitives:

1. **Extend `ThemeId` (`src/lib/theme/theme.types.ts` & `theme.constants.ts`)**:
   - Add the new kebab-case slug to `ThemeId` and `VALID_THEME_IDS`.
2. **Register Metadata (`src/lib/theme/theme.registry.ts`)**:
   - Add a `ThemeDefinition` object to `THEME_REGISTRY` and `THEME_MAP` with `id`, `name`, `shortName`, `description`, `mode` (`"light" | "dark"`), `density`, `radiusLabel`, and `preview` swatches.
3. **Create Theme Stylesheet (`src/styles/themes/<new-theme>.css`)**:
   - Copy an existing theme stylesheet (e.g. `premium-enterprise.css`), replace the selector with `[data-theme="<new-theme>"]`, and populate **all** standard, surface, brand, status, chart, sidebar, radius, density, and shadow CSS variables.
   - Import it in `src/styles/themes/index.css`.
4. **Update Anti-FOUC Bootstrap (`index.html`)**:
   - Add `"<new-theme>": "light" | "dark"` to the `VALID` map in the `<head>` bootstrap script so saved selections render without flicker before React hydrates.
5. **Verify Contrast & Run Tests**:
   - Check WCAG 2.2 AA contrast (`>=4.5:1` normal text, `>=3:1` UI borders/icons).
   - Run `pnpm test` (`src/lib/theme/__tests__/theme.test.ts` automatically validates stylesheet tokens and `index.html` parity against `VALID_THEME_IDS`!).

---

## 2. Introducing a New Semantic Token

1. Add the base CSS variable to **every** file in `src/styles/themes/*.css`.
2. Expose it in `src/styles/tokens.css` inside `@theme inline` (e.g. `--color-my-token: var(--my-token);`).
3. Document it in `DESIGN-TOKENS.md`.
4. Consume it in shared `shadcn/ui` CVA variants or layout components—avoid one-off page CSS variables.

---

## 3. Rules for Theme-Aware Components

- **Never** check `if (theme === "dark-premium")` in component JSX for styling.
- **Never** hardcode `bg-white`, `bg-black`, `text-gray-*`, `bg-teal-*`, or arbitrary hex colors in feature/page components (hardware LED simulation canvases are the sole documented exception).
- Always pair surfaces with their matching foregrounds (`bg-card text-card-foreground`, `bg-brand-subtle text-brand-subtle-foreground`, `bg-success-subtle text-success-subtle-foreground`).
- Use `ThemeSwitcher` or `useTheme()` (`@/hooks/use-theme`) only when building appearance UI.
