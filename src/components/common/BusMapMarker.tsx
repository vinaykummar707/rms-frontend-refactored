import { Bus } from "lucide-react";
import { cn } from "cn";

export interface BusMapMarkerProps {
  label?: string;
  color?: string;
  selected?: boolean;
  hasFault?: boolean;
  bearing?: number | null;
  size?: "sm" | "md" | "lg";
  activePulse?: boolean;
  ariaLabel?: string;
  onClick?: () => void;
}

const SIZE_CONFIG = {
  sm: {
    pin: "size-8",
    icon: "size-3.5",
    ring: "size-11",
    label: "text-[10px]",
  },
  md: {
    pin: "size-9",
    icon: "size-4",
    ring: "size-12",
    label: "text-[10px]",
  },
  lg: {
    pin: "size-11",
    icon: "size-5",
    ring: "size-14",
    label: "text-[11px]",
  },
} as const;

export function BusMapMarker({
  label,
  color = "var(--primary)",
  selected = false,
  hasFault = false,
  bearing,
  size = "md",
  activePulse = false,
  ariaLabel,
  onClick,
}: BusMapMarkerProps) {
  const cfg = SIZE_CONFIG[size];
  const hasBearing =
    bearing !== null && bearing !== undefined && Number.isFinite(bearing);

  const pinBody = (
    <div className="relative flex flex-col items-center gap-1">
      <div className="relative flex items-center justify-center">
        {activePulse && (
          <span
            aria-hidden="true"
            className={cn(
              "animate-ping absolute rounded-full opacity-25",
              cfg.ring
            )}
            style={{ backgroundColor: color }}
          />
        )}

        {hasBearing && (
          <div
            aria-hidden="true"
            className={cn("pointer-events-none absolute inset-0 flex items-start justify-center")}
            style={{ transform: `rotate(${bearing}deg)` }}
          >
            <span
              className="-mt-1.5 size-2.5 rotate-45 rounded-xs border-t-2 border-l-2 border-background shadow-xs"
              style={{ backgroundColor: color }}
            />
          </div>
        )}

        <div
          style={{ backgroundColor: color }}
          className={cn(
            "relative flex items-center justify-center rounded-full border-2 border-background text-primary-foreground shadow-lg transition-transform",
            cfg.pin,
            selected
              ? "scale-125 ring-2 ring-primary ring-offset-2 ring-offset-background"
              : onClick
                ? "group-hover:scale-110"
                : ""
          )}
        >
          <Bus aria-hidden="true" className={cfg.icon} />
        </div>

        {hasFault && (
          <span
            className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-background bg-destructive"
            title="Active DTC Fault"
          />
        )}
      </div>

      {label && (
        <span
          className={cn(
            "flex items-center gap-1 rounded-md border border-border bg-card/95 px-1.5 py-0.5 font-mono font-semibold text-foreground shadow-xs backdrop-blur-xs",
            cfg.label
          )}
        >
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
          />
          {label}
        </span>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group flex flex-col items-center focus:outline-none"
        aria-label={ariaLabel || (label ? `Select bus ${label}` : "Bus location")}
      >
        {pinBody}
      </button>
    );
  }

  return (
    <div
      role="img"
      aria-label={ariaLabel || (label ? `Bus ${label}` : "Bus location")}
      className="flex flex-col items-center"
    >
      {pinBody}
    </div>
  );
}
