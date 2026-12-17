import type { ReactNode } from "react";
import { cn } from "cn";
import { Checkbox } from "@/components/ui/checkbox";

interface MasterListItemProps {
  id?: string;
  selected?: boolean;
  onSelect: () => void;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  checkboxAriaLabel?: string;
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  inactive?: boolean;
  className?: string;
}

export function MasterListItem({
  id,
  selected = false,
  onSelect,
  checked,
  onCheckedChange,
  checkboxAriaLabel,
  leading,
  title,
  subtitle,
  meta,
  trailing,
  inactive = false,
  className,
}: MasterListItemProps) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        "group relative flex cursor-pointer items-start gap-2.5 px-4 py-3 transition-colors outline-none select-none",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
        selected
          ? "bg-surface-selected text-surface-selected-foreground"
          : "bg-transparent text-foreground hover:bg-surface-hover",
        inactive && !selected && "opacity-75",
        className
      )}
    >
      {onCheckedChange && (
        <div
          className="mt-0.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Checkbox
            checked={Boolean(checked)}
            onCheckedChange={(val) => onCheckedChange(Boolean(val))}
            aria-label={checkboxAriaLabel ?? "Select item"}
          />
        </div>
      )}

      {leading && <div className="mt-0.5 shrink-0">{leading}</div>}

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1 truncate text-sm font-semibold leading-snug text-foreground">
            {title}
          </div>
          {trailing && (
            <div
              className="flex shrink-0 items-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              {trailing}
            </div>
          )}
        </div>

        {subtitle && (
          <div className="truncate text-xs text-muted-foreground leading-snug">
            {subtitle}
          </div>
        )}

        {meta && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {meta}
          </div>
        )}
      </div>
    </div>
  );
}
