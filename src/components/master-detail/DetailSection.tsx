import type { ReactNode } from "react";
import { cn } from "cn";
import { ArrowUpRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export type DetailTone =
  | "brand"
  | "info"
  | "success"
  | "warning"
  | "destructive"
  | "neutral";

const TONE_TOKENS: Record<
  DetailTone,
  {
    headerBg: string;
    iconBox: string;
    tileSurface: string;
    metricSurface: string;
    metricValue: string;
  }
> = {
  brand: {
    headerBg: "bg-linear-to-r from-brand-subtle/65 via-surface-tinted/35 to-card",
    iconBox: "border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground",
    tileSurface:
      "border-brand-border/70 bg-surface-tinted/45 hover:border-brand-border",
    metricSurface:
      "border-brand-border/70 bg-linear-to-br from-brand-subtle/45 via-card to-card",
    metricValue: "text-brand-text",
  },
  info: {
    headerBg: "bg-linear-to-r from-info-subtle/65 via-info-subtle/20 to-card",
    iconBox: "border-info/35 bg-info-subtle text-info-subtle-foreground",
    tileSurface: "border-info/30 bg-info-subtle/30 hover:border-info/55",
    metricSurface:
      "border-info/30 bg-linear-to-br from-info-subtle/45 via-card to-card",
    metricValue: "text-info-subtle-foreground",
  },
  success: {
    headerBg: "bg-linear-to-r from-success-subtle/65 via-success-subtle/20 to-card",
    iconBox: "border-success/35 bg-success-subtle text-success-subtle-foreground",
    tileSurface: "border-success/30 bg-success-subtle/30 hover:border-success/55",
    metricSurface:
      "border-success/30 bg-linear-to-br from-success-subtle/45 via-card to-card",
    metricValue: "text-success-subtle-foreground",
  },
  warning: {
    headerBg: "bg-linear-to-r from-warning-subtle/65 via-warning-subtle/20 to-card",
    iconBox: "border-warning/35 bg-warning-subtle text-warning-subtle-foreground",
    tileSurface: "border-warning/30 bg-warning-subtle/30 hover:border-warning/55",
    metricSurface:
      "border-warning/30 bg-linear-to-br from-warning-subtle/45 via-card to-card",
    metricValue: "text-warning-subtle-foreground",
  },
  destructive: {
    headerBg:
      "bg-linear-to-r from-destructive-subtle/65 via-destructive-subtle/20 to-card",
    iconBox:
      "border-destructive/35 bg-destructive-subtle text-destructive-subtle-foreground",
    tileSurface:
      "border-destructive/30 bg-destructive-subtle/30 hover:border-destructive/55",
    metricSurface:
      "border-destructive/30 bg-linear-to-br from-destructive-subtle/45 via-card to-card",
    metricValue: "text-destructive-subtle-foreground",
  },
  neutral: {
    headerBg: "bg-linear-to-r from-muted/55 via-card to-card",
    iconBox: "border-border bg-secondary text-secondary-foreground",
    tileSurface:
      "border-border/80 bg-surface-sunken/55 hover:border-brand-border/60 hover:bg-surface-tinted/35",
    metricSurface:
      "border-border/85 bg-linear-to-br from-muted/35 via-card to-card",
    metricValue: "text-foreground",
  },
};

interface DetailSectionProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  tone?: DetailTone;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function DetailSection({
  title,
  description,
  icon,
  tone = "brand",
  actions,
  children,
  className,
  contentClassName,
}: DetailSectionProps) {
  const styles = TONE_TOKENS[tone];

  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border/90 bg-card shadow-surface",
        className
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-3 border-b border-border/80 px-4 py-3",
          styles.headerBg
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && (
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg border shadow-2xs [&_svg]:size-4",
                styles.iconBox
              )}
            >
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold tracking-tight text-foreground">
              {title}
            </h3>
            {description && (
              <p className="truncate text-xs text-muted-foreground">
                {description}
              </p>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
        )}
      </div>

      <div className={cn("p-4", contentClassName)}>{children}</div>
    </section>
  );
}

interface DetailFieldGridProps {
  columns?: 2 | 3;
  children: ReactNode;
  className?: string;
}

export function DetailFieldGrid({
  columns = 2,
  children,
  className,
}: DetailFieldGridProps) {
  return (
    <div
      className={cn(
        "grid gap-3",
        columns === 3
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          : "grid-cols-1 sm:grid-cols-2",
        className
      )}
    >
      {children}
    </div>
  );
}

interface DetailFieldRowProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  tone?: DetailTone;
  mono?: boolean;
  colSpan?: 2 | 3;
  className?: string;
}

export function DetailFieldRow({
  label,
  value,
  icon,
  tone = "neutral",
  mono = false,
  colSpan,
  className,
}: DetailFieldRowProps) {
  const styles = TONE_TOKENS[tone];
  const iconTone = tone === "neutral" ? TONE_TOKENS.brand.iconBox : styles.iconBox;

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col justify-between gap-2 rounded-xl border px-3.5 py-3 transition-colors",
        styles.tileSurface,
        colSpan === 2 && "sm:col-span-2",
        colSpan === 3 && "sm:col-span-2 lg:col-span-3",
        className
      )}
    >
      <div className="flex items-center gap-2">
        {icon && (
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-md border [&_svg]:size-3.5",
              iconTone
            )}
          >
            {icon}
          </span>
        )}
        <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      </div>
      <div
        className={cn(
          "min-w-0 break-words text-sm font-semibold leading-snug text-foreground",
          mono &&
            "font-mono text-xs tracking-tight text-foreground/95"
        )}
      >
        {value ?? <span className="font-normal text-muted-foreground">—</span>}
      </div>
    </div>
  );
}

export interface DetailMetricItem {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  icon?: ReactNode;
  tone?: DetailTone;
}

export function DetailMetricGrid({
  items,
  className,
}: {
  items: DetailMetricItem[];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-3",
        items.length === 2 && "grid-cols-1 sm:grid-cols-2",
        items.length === 3 && "grid-cols-1 sm:grid-cols-3",
        items.length >= 4 && "grid-cols-2 lg:grid-cols-4",
        className
      )}
    >
      {items.map((item) => {
        const tone = item.tone ?? "neutral";
        const styles = TONE_TOKENS[tone];

        return (
          <div
            key={item.label}
            className={cn(
              "flex items-center justify-between gap-3 overflow-hidden rounded-xl border px-4 py-3.5 shadow-surface transition-colors",
              styles.metricSurface
            )}
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {item.label}
              </span>
              <div
                className={cn(
                  "truncate text-base font-bold tracking-tight tabular-nums",
                  tone === "neutral" ? "text-foreground" : styles.metricValue
                )}
              >
                {item.value}
              </div>
              {item.caption && (
                <span className="truncate text-xs text-muted-foreground">
                  {item.caption}
                </span>
              )}
            </div>
            {item.icon && (
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-xl border shadow-2xs [&_svg]:size-4",
                  styles.iconBox
                )}
              >
                {item.icon}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface DetailModuleTileProps {
  title: string;
  subtitle?: string;
  description?: string;
  icon?: ReactNode;
  enabled: boolean;
  tone?: DetailTone;
  badge?: ReactNode;
  className?: string;
}

export function DetailModuleTile({
  title,
  subtitle,
  description,
  icon,
  enabled,
  tone = "brand",
  badge,
  className,
}: DetailModuleTileProps) {
  const styles = TONE_TOKENS[tone];

  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3 overflow-hidden rounded-xl border p-3.5 transition-colors",
        enabled
          ? styles.tileSurface
          : "border-dashed border-border/80 bg-surface-sunken/40 opacity-75",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && (
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl border shadow-2xs [&_svg]:size-4",
                enabled ? styles.iconBox : TONE_TOKENS.neutral.iconBox
              )}
            >
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h4 className="truncate text-sm font-semibold text-foreground">
              {title}
            </h4>
            {subtitle && (
              <p className="truncate text-[11px] font-medium text-muted-foreground">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {badge ?? (
          <Badge
            variant={enabled ? "success" : "secondary"}
            className="shrink-0 text-[10px]"
          >
            {enabled ? "Active" : "Disabled"}
          </Badge>
        )}
      </div>

      {description && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  );
}

interface DetailLinkTileProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  tone?: DetailTone;
  badge?: ReactNode;
  onClick: () => void;
  className?: string;
}

export function DetailLinkTile({
  title,
  description,
  icon,
  tone = "brand",
  badge,
  onClick,
  className,
}: DetailLinkTileProps) {
  const styles = TONE_TOKENS[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border p-3.5 text-left transition-all",
        styles.tileSurface,
        "hover:shadow-surface focus-visible:ring-2 focus-visible:ring-ring/60 outline-none",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-xl border shadow-2xs transition-transform duration-150 group-hover:scale-105 [&_svg]:size-4",
              styles.iconBox
            )}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">
              {title}
            </span>
            {badge}
          </div>
          {description && (
            <span className="block truncate text-xs text-muted-foreground">
              {description}
            </span>
          )}
        </div>
      </div>

      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
    </button>
  );
}

interface CompactMetricItem {
  label: string;
  value: ReactNode;
  tone?: "default" | "brand" | "success" | "warning" | "info";
}

const METRIC_TONE: Record<NonNullable<CompactMetricItem["tone"]>, string> = {
  default: "bg-card text-foreground border-border shadow-2xs",
  brand: "bg-brand-subtle text-brand-subtle-foreground border-brand-border shadow-2xs",
  success: "bg-success-subtle text-success-subtle-foreground border-success/35 shadow-2xs",
  warning: "bg-warning-subtle text-warning-subtle-foreground border-warning/35 shadow-2xs",
  info: "bg-info-subtle text-info-subtle-foreground border-info/35 shadow-2xs",
};

export function CompactMetricStrip({
  items,
  className,
}: {
  items: CompactMetricItem[];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-1.5",
        items.length === 2 && "grid-cols-2",
        items.length === 3 && "grid-cols-3",
        items.length >= 4 && "grid-cols-4",
        className
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            "flex flex-col rounded-lg border px-2.5 py-1.5",
            METRIC_TONE[item.tone ?? "default"]
          )}
        >
          <span className="truncate text-[10px] font-medium uppercase tracking-wider opacity-80">
            {item.label}
          </span>
          <span className="truncate text-sm font-bold tabular-nums leading-tight">
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );
}
