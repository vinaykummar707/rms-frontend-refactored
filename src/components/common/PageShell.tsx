import type { ReactNode } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

interface PageContainerProps {
  children: ReactNode;
  className?: string;
}

/**
 * Standard outer layout container for application pages inside the main shell.
 */
export function PageContainer({ children, className }: PageContainerProps) {
  return (
    <div className={cn("mx-auto flex w-full max-w-screen-2xl flex-col gap-(--section-gap)", className)}>
      {children}
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  count?: number;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/**
 * Standardized page header with teal brand icon plinth, title, count badge, subtitle, and actions.
 */
export function PageHeader({
  title,
  description,
  icon,
  count,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 border-b border-border/75 pb-5 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {icon && (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground shadow-2xs [&_svg]:size-4.5">
              {icon}
            </span>
          )}
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {title}
          </h1>
          {typeof count === "number" && (
            <Badge variant="brand" className="tabular-nums font-semibold">
              {count.toLocaleString()}
            </Badge>
          )}
          {badge}
        </div>
        {description && (
          <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>
        )}
      </div>

      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

type StatTone = "primary" | "success" | "warning" | "info" | "destructive" | "muted";

const STAT_TONE_CLASSES: Record<
  StatTone,
  { icon: string; bar: string; cardVariant: "default" | "tinted" }
> = {
  primary: {
    icon: "border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground",
    bar: "bg-primary",
    cardVariant: "tinted",
  },
  success: {
    icon: "border-success/30 bg-success-subtle text-success",
    bar: "bg-success",
    cardVariant: "default",
  },
  warning: {
    icon: "border-warning/30 bg-warning-subtle text-warning",
    bar: "bg-warning",
    cardVariant: "default",
  },
  info: {
    icon: "border-info/30 bg-info-subtle text-info",
    bar: "bg-info",
    cardVariant: "default",
  },
  destructive: {
    icon: "border-destructive/30 bg-destructive-subtle text-destructive",
    bar: "bg-destructive",
    cardVariant: "default",
  },
  muted: {
    icon: "border-border bg-muted text-muted-foreground",
    bar: "bg-muted-foreground/40",
    cardVariant: "default",
  },
};

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
  description?: string;
  featured?: boolean;
  className?: string;
}

/**
 * Expressive KPI summary card with semantic accent stripe, icon plinth, and tabular numerals.
 */
export function StatCard({
  label,
  value,
  icon,
  tone = "primary",
  description,
  featured = false,
  className,
}: StatCardProps) {
  const toneStyles = STAT_TONE_CLASSES[tone];
  return (
    <Card
      variant={featured ? "brand" : toneStyles.cardVariant}
      className={cn("relative py-0", className)}
    >
      {!featured && (
        <span
          aria-hidden="true"
          className={cn("absolute inset-y-3 left-0 w-1 rounded-r-full", toneStyles.bar)}
        />
      )}
      <CardContent className="flex items-center justify-between gap-3 p-4 pl-4.5">
        <div className="min-w-0 space-y-1">
          <p
            className={cn(
              "truncate text-xs font-medium",
              featured ? "text-surface-brand-foreground/80" : "text-muted-foreground"
            )}
          >
            {label}
          </p>
          <div
            className={cn(
              "text-2xl font-bold tracking-tight tabular-nums",
              featured ? "text-surface-brand-foreground" : "text-foreground"
            )}
          >
            {value}
          </div>
          {description && (
            <p
              className={cn(
                "truncate text-xs",
                featured ? "text-surface-brand-foreground/75" : "text-muted-foreground"
              )}
            >
              {description}
            </p>
          )}
        </div>
        {icon && (
          <div
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl border shadow-2xs [&_svg]:size-5",
              featured
                ? "border-surface-brand-foreground/20 bg-surface-brand-foreground/10 text-surface-brand-foreground"
                : toneStyles.icon
            )}
          >
            {icon}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
