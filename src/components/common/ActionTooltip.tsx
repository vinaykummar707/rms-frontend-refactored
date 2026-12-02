import type { ReactElement, ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface ActionTooltipProps {
  label: ReactNode;
  children: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  disabled?: boolean;
}

/**
 * Shared Base UI tooltip wrapper rendering directly on the child trigger element
 * so interactive buttons are never nested.
 */
export function ActionTooltip({
  label,
  children,
  side = "top",
  align = "center",
  disabled = false,
}: ActionTooltipProps) {
  if (disabled || !label) {
    return children;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side} align={align}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
