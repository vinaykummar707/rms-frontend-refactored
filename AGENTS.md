# Engineering Guidelines — Navitronix RMS

## Mandatory UI & Multi-Theme Architecture Rules

All frontend components, pages, dialogs, tables, and shared UI patterns **must** adhere to the following rules:

1. **Zero Hardcoded Colors**:
   - Never use raw Tailwind palette colors (`bg-white`, `bg-black`, `bg-gray-*`, `bg-slate-*`, `bg-teal-*`, `bg-emerald-*`, `bg-amber-*`, `bg-blue-*`) or inline hex/RGB/HSL values in pages, dialogs, or feature components.
   - Always use centralized semantic CSS variables via Tailwind utilities defined in `src/styles/tokens.css` (`bg-background`, `bg-card`, `bg-surface-sunken`, `bg-surface-tinted`, `bg-brand-subtle`, `text-brand-subtle-foreground`, `border-brand-border`, `bg-success-subtle`, `bg-warning-subtle`, `bg-info-subtle`, `bg-destructive-subtle`, etc.).
   - **Sole Exception**: Hardware LED signboard pixel colors (`#ffbf00`, `#ff2222`, `#141414`, and `bg-black` hardware bezel) in LED simulation components, and the isolated miniature swatch thumbnails inside `ThemePreviewCard` and `ThemeSwitcher`.

2. **No Theme-Conditional JSX**:
   - Components must automatically adapt across all 16 supported themes (`premium-enterprise`, `vivid-saas`, `rich-automotive`, `dark-premium`, `ocean-blue`, `royal-amethyst`, `forest-sage`, `solar-amber`, `rose-quartz`, `nordic-frost`, `graphite-pro`, `cyber-indigo`, `terracotta-studio`, `electric-cobalt`, `champagne-luxe`, `midnight-aurora`) purely through CSS variables (`[data-theme="..."]` + `.dark` root synchronization).
   - Never branch JSX classes or inline styles by comparing `theme === "..."`.

3. **Use `shadcn/ui` (`base-nova` / `@base-ui/react`) Properly**:
   - Always wrap `SelectItem` in `<SelectGroup>`, and `DropdownMenuItem` / `DropdownMenuLabel` / `DropdownMenuRadioGroup` inside `<DropdownMenuGroup>` or group structures.
   - Use `render={<Component />}` (never `asChild`) when composing custom triggers cleanly.
   - Use `PageContainer`, `PageHeader`, `StatCard`, `SearchInput`, `EmptyState`, `ErrorState`, `ConfirmAlertDialog`, `DataTablePagination`, and `ActionTooltip` from `@/components/common/` for uniform page architecture.

4. **Strictly Preserve Functional Contracts**:
   - UI changes must never alter business logic, API payloads, React Query keys/configs, RBAC checks, routes, or E2E selector contracts (`role="alert"`, `#email`, `#password`, `#password ~ button`, `header button.rounded-full`, `All Organizations`, `Sign out`).

5. **Verification**:
   - Before completing UI or theme work, run `pnpm typecheck`, `pnpm build`, `pnpm test`, and ESLint checks across modified UI files.
