import { Check, Moon, Sun } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { RadioGroupItem } from "@/components/ui/radio-group";
import type { ThemeDefinition } from "@/lib/theme/theme.types";

export interface ThemePreviewCardProps {
  definition: ThemeDefinition;
  selected: boolean;
}

/**
 * Accessible theme option card rendering its miniature layout preview inside an
 * isolated `[data-theme]` container so real CSS custom properties resolve accurately
 * without affecting `document.documentElement`.
 */
export function ThemePreviewCard({
  definition,
  selected,
}: ThemePreviewCardProps) {
  const radioId = `theme-option-${definition.id}`;

  return (
    <label
      htmlFor={radioId}
      className="group block cursor-pointer focus-within:outline-none"
    >
      <Card
        variant={selected ? "tinted" : "interactive"}
        className={cn(
          "relative gap-3 p-3.5 transition-all duration-150",
          selected
            ? "ring-2 ring-primary shadow-elevated"
            : "hover:ring-brand-border"
        )}
      >
        {/* Scoped Miniature App Layout Preview powered by live CSS variables */}
        <div
          data-theme={definition.id}
          aria-hidden="true"
          className="relative flex h-24 w-full overflow-hidden rounded-lg border border-border bg-background text-foreground shadow-2xs"
        >
          {/* Mini Sidebar */}
          <div className="flex w-11 shrink-0 flex-col gap-1.5 border-r border-sidebar-border bg-sidebar p-2">
            <div className="size-2.5 rounded-sm bg-sidebar-primary" />
            <div className="mt-1 h-1.5 w-full rounded-full bg-sidebar-primary opacity-95" />
            <div className="h-1.5 w-4/5 rounded-full bg-sidebar-foreground opacity-35" />
            <div className="h-1.5 w-3/4 rounded-full bg-sidebar-foreground opacity-35" />
          </div>

          {/* Mini Workspace */}
          <div className="flex flex-1 flex-col gap-1.5 p-2">
            {/* Mini Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="h-2 w-16 rounded-full bg-foreground opacity-80" />
              <div className="h-3 w-8 rounded-sm bg-primary" />
            </div>

            {/* Mini Content Cards */}
            <div className="grid flex-1 grid-cols-3 gap-1.5 pt-0.5">
              <div className="col-span-2 flex flex-col justify-between rounded-md border border-border bg-card p-1.5 shadow-2xs">
                <div className="h-1.5 w-12 rounded-full bg-foreground opacity-70" />
                <div className="flex items-center gap-1">
                  <span className="h-2 w-7 rounded-sm bg-accent" />
                  <span className="h-2 w-5 rounded-sm bg-primary" />
                </div>
              </div>
              <div className="flex flex-col justify-between rounded-md border border-border bg-surface-tinted p-1.5">
                <span className="h-2 w-4 rounded-sm bg-primary" />
                <span className="h-1.5 w-full rounded-full bg-foreground opacity-45" />
              </div>
            </div>
          </div>

          {selected && (
            <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
              <Check className="size-3 stroke-[2.5]" />
            </span>
          )}
        </div>

        {/* Metadata & Accessible Radio Control */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <RadioGroupItem id={radioId} value={definition.id} />
              <span className="text-sm font-semibold text-foreground">
                {definition.name}
              </span>
              {selected && <Badge variant="brand">Active</Badge>}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {definition.description}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <Badge
              variant={definition.mode === "dark" ? "secondary" : "outline"}
              className="gap-1"
            >
              {definition.mode === "dark" ? (
                <Moon className="size-3" />
              ) : (
                <Sun className="size-3" />
              )}
              <span className="capitalize">{definition.mode}</span>
            </Badge>
            <span className="text-[11px] font-medium text-muted-foreground">
              {definition.category}
            </span>
          </div>
        </div>

        {/* Characteristics + Live Token Color Swatches Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs">
          <span className="truncate font-mono text-muted-foreground">
            {definition.radiusLabel} • {definition.density} • {definition.elevationLabel}
          </span>

          <div
            data-theme={definition.id}
            aria-label={`${definition.name} live color swatches`}
            className="flex shrink-0 items-center gap-1"
          >
            <span className="size-3.5 rounded-full border border-border bg-sidebar shadow-2xs" />
            <span className="size-3.5 rounded-full border border-border bg-primary shadow-2xs" />
            <span className="size-3.5 rounded-full border border-border bg-accent shadow-2xs" />
            <span className="size-3.5 rounded-full border border-border bg-card shadow-2xs" />
            <span className="size-3.5 rounded-full border border-border bg-background shadow-2xs" />
          </div>
        </div>
      </Card>
    </label>
  );
}
