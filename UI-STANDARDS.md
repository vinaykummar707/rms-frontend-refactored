# UI Standards — Navitronix RMS

This document defines the enforceable presentation-layer architecture and shadcn/ui (`base-nova`) standards for the application.

---

## 1. Tech Stack & Primitive Base

- **Primitive Base**: `@base-ui/react` (`style: "base-nova"` in `components.json`) — **NOT Radix UI**.
- **Composition Prop**: Use `render={<Component />}` (not `asChild`). When rendering a `<Button>` or trigger as a non-button element (`<Link>`, `<a>`, `<span>`), pass `nativeButton={false}` when using raw triggers (`Button` handles `nativeButton={props.render ? false : true}` automatically).
- **CSS & Tokens**: Tailwind CSS v4 (`@import "tailwindcss";` + `@theme inline` in [src/index.css](file:///c:/Users/sradh/exes/rms-frontend-refactored/src/index.css)).
- **Icons**: `lucide-react` exclusively (plus `material-symbols-outlined` solely for signboard hardware glyphs).
- **Class Merging**: Always import `cn` from `"cn"` for conditional class names. Never use string template interpolation for conditional classes.

---

## 2. Semantic Color System & Themes

All colors must come from centralized CSS variables in [src/index.css](file:///c:/Users/sradh/exes/rms-frontend-refactored/src/index.css). Page and feature components **must never** hardcode Tailwind palette colors (`bg-white`, `bg-emerald-600`, `text-blue-600`, `border-slate-200`, etc.) or manual `dark:` color overrides.

### Standard Tokens
- **Surfaces**: `bg-background` / `text-foreground`, `bg-card` / `text-card-foreground`, `bg-popover` / `text-popover-foreground`, `bg-muted` / `text-muted-foreground`.
- **Actions & Emphasis**: `bg-primary` / `text-primary-foreground`, `bg-secondary` / `text-secondary-foreground`, `bg-accent` / `text-accent-foreground`.
- **Destructive**: `bg-destructive` / `text-destructive` / `border-destructive`.
- **Borders & Inputs**: `border-border`, `border-input`, `ring-ring`.
- **Sidebar**: `bg-sidebar`, `text-sidebar-foreground`, `bg-sidebar-accent`, `text-sidebar-accent-foreground`, `border-sidebar-border`.

### Extended Semantic Status Tokens
Defined in `:root` and `.dark` inside `src/index.css` and exposed via `@theme inline`:
- **Success**: `bg-success`, `text-success`, `text-success-foreground`, `bg-success/10 border-success/30`
- **Warning**: `bg-warning`, `text-warning`, `text-warning-foreground`, `bg-warning/10 border-warning/30`
- **Info**: `bg-info`, `text-info`, `text-info-foreground`, `bg-info/10 border-info/30`

### Intentional Domain Exceptions
Hardware signboard simulation colors (`#ffbf00` Amber LED, `#ff2222` Red LED, `#141414` / `bg-black` hardware matrix bezel in `CanvasText.tsx`, `LedSignBoard.tsx`, and `RouteCreationLayout.tsx`) represent physical LED hardware output and are preserved intentionally.

---

## 3. Component Selection Matrix

| Requirement | Standard Component | Never Use |
|---|---|---|
| Primary / secondary / destructive action | `Button` (`default`, `secondary`, `outline`, `ghost`, `destructive`, `link`) | Styled `<div>`, `<a className="bg-primary ...">` |
| Option set (2–6 choices) | `ToggleGroup` + `ToggleGroupItem` | Mapped `Button` or raw `<button>` tabs |
| Status / tag indicator | `Badge` (`default`, `secondary`, `destructive`, `outline`, `success`, `warning`, `info`) | Raw `<span>` pills |
| Search input with clear button | `<SearchInput>` (`InputGroup` + `InputGroupInput` + `InputGroupAddon`) | `div.relative` + absolute `<Search>` + raw `<button>` |
| Standard form field | `FieldGroup` + `Field` + `FieldLabel` + `FieldError` | `div.space-y-1.5` + `<p>` error |
| Selectable card / checkbox option | `FieldLabel` + `Field` + `Checkbox` | `<div role="checkbox">` wrapping disabled `<Checkbox>` |
| Dropdown options | `Select` with `items` prop + `SelectGroup` inside `SelectContent` | Direct `SelectItem` without `SelectGroup` |
| Contextual menu | `DropdownMenu` with `DropdownMenuGroup` | Un-grouped `DropdownMenuItem` |
| Focused modal task | `Dialog` with `DialogHeader` (`DialogTitle` + `DialogDescription`) & `DialogFooter` | Modal without `DialogTitle` |
| Destructive / discard confirmation | `AlertDialog` (or `<ConfirmAlertDialog>`) | `window.confirm()` or `Dialog` without Cancel |
| Inline callout / notice | `Alert` (`default`, `destructive`, `warning`, `success`, `info`) | Custom bordered `<div>` |
| Empty / restricted state | `Empty` (or `<EmptyState>`) | Custom `border-dashed` `<div>` |
| Loading indicator | `<Spinner />` (in buttons: `<Spinner data-icon="inline-start" />`) | Custom `border-4 animate-spin` divs or `<Loader2>` |
| Loading placeholders | `<Skeleton />` matching final layout grid | Custom `animate-pulse` divs |
| Expandable section | `Collapsible` | Native `<details>` / `<summary>` |
| Tabular records | `Table` (`TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`) | Raw `<table>` / `<tr>` / `<th>` / `<td>` |
| Toast notifications | `Toaster` + `toast` from `@/components/ui/toast` via `notify` | Custom `createPortal` toast container |

---

## 4. Typography & Numerical Alignment

| Element | Standard Classes |
|---|---|
| Page Title (`<h1>`) | `text-xl font-semibold tracking-tight text-foreground` |
| Section / Panel Title | `text-base font-semibold text-foreground` |
| Card Title | `text-sm font-semibold leading-snug text-card-foreground` |
| Body & Table Cells | `text-sm` (or `text-xs` in high-density toolbars/tables) |
| Form Labels | `text-xs font-medium` / `text-sm font-medium` (via `FieldLabel`) |
| Supporting Description | `text-xs text-muted-foreground` or `text-sm text-muted-foreground` |
| Minimum Legible Text | `text-xs` (12px). Avoid `text-[9px]` and `text-[10px]` except hardware-compact labels where necessary. |
| Numeric Alignment | Apply `tabular-nums` on counts, KPI metrics, percentages, coordinates, file sizes, and pagination indices. |

---

## 5. Spacing, Sizing & Layout Rules

- **No `space-y-*` / `space-x-*`**: Always use `flex flex-col gap-*` or `flex items-center gap-*` or CSS `grid gap-*`.
- **Equal Dimensions**: Use `size-*` (`size-8`, `size-9`, `size-4`) instead of `w-* h-*`.
- **Truncation**: Use `truncate` shorthand instead of `overflow-hidden text-ellipsis whitespace-nowrap`.
- **Icons inside Components**:
  - Inside `Button`: add `data-icon="inline-start"` or `data-icon="inline-end"` and omit `size-*` / `h-* w-*` / `mr-*`.
  - Inside `DropdownMenuItem`, `Alert`, `SidebarMenuButton`: omit manual `size-*` classes; primitive CSS handles icon sizing.
- **Page Structure**:
  - Management / List Pages: `<PageContainer>` -> `<PageHeader>` -> `<FilterToolbar>` -> Data `Table` or Responsive Grid -> `<DataTablePagination>`.
  - Workspace / Editor Pages: Maximize canvas and inspector height (`h-[100dvh]`), responsive stacking below `md`, no excessive Card wrappers.

---

## 6. Button Hierarchy & Action Placement

- **One Primary Action** (`variant="default"`) per toolbar or dialog footer.
- **Supporting Actions**: `variant="outline"` (Refresh, Export, Cancel) or `variant="secondary"`.
- **Low-Emphasis / Row Actions**: `variant="ghost"` (`size="icon-sm"` for row edit/copy/preview).
- **Destructive Actions**: `variant="destructive"` (or `variant="ghost"` with `text-destructive hover:bg-destructive/10` in dense rows/cards).
- **Dialog Footers**: Cancel (`variant="outline"`) on the left/first, Primary or Destructive confirm on the right.

---

## 7. Accessibility Guidelines (WCAG 2.2 AA)

- Every icon-only `Button` **must** have a descriptive `aria-label`.
- Every `Dialog` and `AlertDialog` **must** render a `DialogTitle` / `AlertDialogTitle` (use `sr-only` if visually hidden) and `DialogDescription` / `AlertDialogDescription`.
- Form validation binds `data-invalid={Boolean(error)}` on `Field` and `aria-invalid={Boolean(error)}` on the input/select control.
- Never remove focus rings (`focus-visible:ring-*`) without an accessible replacement.
- Never use clickable `<div>` elements for checkbox/radio controls; use native/Base UI interactive primitives (`Checkbox`, `Switch`, `Button`, `Tabs`).

---

## 8. Correct vs. Incorrect Examples

### Select with Base UI
```tsx
// Incorrect
<SelectContent>
  {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
</SelectContent>

// Correct
<SelectContent>
  <SelectGroup>
    {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
  </SelectGroup>
</SelectContent>
```

### Button with Loading & Icon
```tsx
// Incorrect
<Button disabled={isSaving}>
  {isSaving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
  Save
</Button>

// Correct
<Button disabled={isSaving}>
  {isSaving ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
  {isSaving ? "Saving..." : "Save"}
</Button>
```

### Status Badge
```tsx
// Incorrect
<span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">Active</span>

// Correct
<Badge variant="success">Active</Badge>
```
