import type { ReactNode } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/common/StateFeedback";
import { Save, X } from "lucide-react";
import type { WorkspaceMode } from "./types";

interface DetailWorkspacePanelProps {
  mode?: WorkspaceMode;
  isEmpty?: boolean;
  emptyIcon?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  icon?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  badges?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  bodyClassName?: string;
  className?: string;
}

export function DetailWorkspacePanel({
  mode = "view",
  isEmpty = false,
  emptyIcon,
  emptyTitle = "Select a record to inspect",
  emptyDescription = "Choose an item from the list on the left to view its full details, or create a new record.",
  emptyAction,
  icon,
  title,
  subtitle,
  badges,
  actions,
  footer,
  children,
  bodyClassName,
  className,
}: DetailWorkspacePanelProps) {
  if (isEmpty && mode === "view") {
    return (
      <section
        className={cn(
          "flex h-full min-h-0 min-w-0 flex-1 items-center justify-center overflow-y-auto p-8",
          className
        )}
      >
        <div className="w-full max-w-md">
          <EmptyState
            icon={emptyIcon}
            title={emptyTitle}
            description={emptyDescription}
            action={emptyAction}
          />
        </div>
      </section>
    );
  }

  return (
    <section
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
        className
      )}
    >
      {/* Sticky Detail Header */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border/90 bg-linear-to-r from-surface-tinted/80 via-card to-card px-6 py-4">
        <div className="flex min-w-0 items-center gap-3.5">
          {icon && (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground shadow-surface [&_svg]:size-5">
              {icon}
            </span>
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              {title && (
                <h2 className="truncate text-lg font-bold tracking-tight text-foreground">
                  {title}
                </h2>
              )}
              {mode === "create" && <Badge variant="brand">New Record</Badge>}
              {mode === "edit" && <Badge variant="warning">Editing</Badge>}
              {badges}
            </div>
            {subtitle && (
              <div className="truncate text-xs font-medium text-muted-foreground">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </header>

      {/* Independently Scrollable Detail Body */}
      <div
        className={cn(
          "flex-1 min-h-0 overflow-y-auto bg-background px-6 py-5",
          bodyClassName
        )}
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
          {children}
        </div>
      </div>

      {/* Sticky Detail / Form Footer */}
      {footer && (
        <footer className="shrink-0 border-t border-border/90 bg-card px-6 py-3">
          {footer}
        </footer>
      )}
    </section>
  );
}

interface DetailFormFooterProps {
  onCancel: () => void;
  onSubmit?: () => void;
  formId?: string;
  submitLabel?: string;
  submittingLabel?: string;
  cancelLabel?: string;
  isSubmitting?: boolean;
  submitDisabled?: boolean;
  isDirty?: boolean;
  leftContent?: ReactNode;
}

export function DetailFormFooter({
  onCancel,
  onSubmit,
  formId,
  submitLabel = "Save Changes",
  submittingLabel = "Saving...",
  cancelLabel = "Cancel",
  isSubmitting = false,
  submitDisabled = false,
  isDirty = false,
  leftContent,
}: DetailFormFooterProps) {
  return (
    <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {leftContent}
        {isDirty && (
          <Badge variant="warning" className="font-medium">
            Unsaved changes
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="neutral"
          size="sm"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          <X data-icon="inline-start" />
          {cancelLabel}
        </Button>

        <Button
          type={formId ? "submit" : "button"}
          form={formId}
          onClick={formId ? undefined : onSubmit}
          size="sm"
          disabled={isSubmitting || submitDisabled}
        >
          {isSubmitting ? (
            <>
              <Spinner data-icon="inline-start" />
              <span>{submittingLabel}</span>
            </>
          ) : (
            <>
              <Save data-icon="inline-start" />
              <span>{submitLabel}</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
