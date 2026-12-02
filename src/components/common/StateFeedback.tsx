import type { ReactNode } from "react";
import { AlertCircle, Inbox, RefreshCw, ShieldAlert } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/**
 * Standardized empty state composed from shadcn Empty primitives.
 */
export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <Empty className={cn("border border-dashed border-brand-border/60 bg-surface-tinted/50 py-10 shadow-2xs", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {icon ?? <Inbox className="size-5 text-primary" />}
        </EmptyMedia>
        <EmptyTitle className="text-foreground">{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

/**
 * Standardized inline error alert with optional retry button.
 */
export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
  retryLabel = "Retry",
  className,
}: ErrorStateProps) {
  return (
    <Alert variant="destructive" className={className}>
      <AlertCircle />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>{message}</span>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} className="shrink-0">
            <RefreshCw data-icon="inline-start" />
            {retryLabel}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

interface AccessRestrictedStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Standardized access-restricted feedback panel.
 */
export function AccessRestrictedState({
  title = "Access Denied",
  description = "You do not have permission to view this content or feature.",
  action,
  className,
}: AccessRestrictedStateProps) {
  return (
    <Empty className={cn("min-h-[280px] border border-dashed border-destructive/30 bg-destructive-subtle/40 py-12 shadow-2xs", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="border-destructive/30 bg-destructive-subtle text-destructive">
          <ShieldAlert className="size-5" />
        </EmptyMedia>
        <EmptyTitle className="text-foreground">{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
