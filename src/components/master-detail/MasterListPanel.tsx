import type { ReactNode } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState, ErrorState } from "@/components/common/StateFeedback";

interface MasterListPanelProps {
  title: string;
  icon?: ReactNode;
  count?: number;
  badge?: ReactNode;
  headerActions?: ReactNode;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filters?: ReactNode;
  summary?: ReactNode;
  bulkActions?: ReactNode;
  isLoading?: boolean;
  isError?: boolean;
  errorTitle?: string;
  errorDescription?: string;
  onRetry?: () => void;
  isEmpty?: boolean;
  emptyIcon?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  footer?: ReactNode;
  onListKeyDown?: (e: React.KeyboardEvent) => void;
  listAriaLabel?: string;
  children?: ReactNode;
  className?: string;
}

export function MasterListPanel({
  title,
  icon,
  count,
  badge,
  headerActions,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  filters,
  summary,
  bulkActions,
  isLoading = false,
  isError = false,
  errorTitle = "Unable to load records",
  errorDescription = "Check your connection or try refreshing the list.",
  onRetry,
  isEmpty = false,
  emptyIcon,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search or filter criteria.",
  emptyAction,
  footer,
  onListKeyDown,
  listAriaLabel,
  children,
  className,
}: MasterListPanelProps) {
  return (
    <section
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-card",
        className
      )}
    >
      {/* Sticky Master Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon && (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border bg-brand-subtle text-brand-subtle-foreground shadow-2xs [&_svg]:size-4">
              {icon}
            </span>
          )}
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-base font-bold tracking-tight text-foreground">
              {title}
            </h1>
            {typeof count === "number" && (
              <Badge variant="brand" className="shrink-0 tabular-nums font-semibold">
                {count.toLocaleString()}
              </Badge>
            )}
            {badge}
          </div>
        </div>

        {headerActions && (
          <div className="flex shrink-0 items-center gap-1.5">{headerActions}</div>
        )}
      </div>

      {/* Sticky Search, Filters & Summary Toolbar */}
      {(onSearchChange || filters || summary || bulkActions) && (
        <div className="flex shrink-0 flex-col gap-2.5 border-b border-border bg-card px-3 py-2.5">
          {summary}
          {onSearchChange && (
            <SearchInput
              value={searchValue ?? ""}
              onChange={onSearchChange}
              placeholder={searchPlaceholder}
              containerClassName="w-full"
            />
          )}
          {filters}
          {bulkActions}
        </div>
      )}

      {/* Independently Scrollable Master List */}
      <div
        role="listbox"
        aria-label={listAriaLabel ?? title}
        tabIndex={0}
        onKeyDown={onListKeyDown}
        className="flex-1 min-h-0 overflow-y-auto bg-card outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {isLoading ? (
          <div className="flex flex-col divide-y divide-border border-b border-border">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <Skeleton className="size-8 shrink-0 rounded-lg" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-3/5" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="p-4">
            <ErrorState
              title={errorTitle}
              message={errorDescription}
              onRetry={onRetry}
            />
          </div>
        ) : isEmpty ? (
          <div className="p-4">
            <EmptyState
              icon={emptyIcon}
              title={emptyTitle}
              description={emptyDescription}
              action={emptyAction}
            />
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-border border-b border-border">
            {children}
          </div>
        )}
      </div>

      {/* Sticky Footer (Pagination / Count) */}
      {footer && (
        <div className="shrink-0 border-t border-border bg-card px-3.5 py-2.5">
          {footer}
        </div>
      )}
    </section>
  );
}
