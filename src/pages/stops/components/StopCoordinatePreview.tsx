import { lazy, Suspense, useMemo, useState } from "react";
import { MapPin, Maximize2 } from "lucide-react";
import { cn } from "cn";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatCoordinate,
  parseCoordinatePair,
  type StopDirection,
} from "@/features/stops/utils/coordinates";
import { buildStaticMapUrl } from "@/features/stops/utils/staticMapUrl";

const LazyStopCoordinatePreviewDialog = lazy(async () => {
  const mod = await import("./StopCoordinatePreviewDialog");
  return { default: mod.StopCoordinatePreviewDialog };
});

interface StopCoordinatePreviewProps {
  latitude?: string | number | null;
  longitude?: string | number | null;
  oppositeLatitude?: string | number | null;
  oppositeLongitude?: string | number | null;
  direction: StopDirection;
  stopName: string;
}

const DIRECTION_PIN_CLASSES: Record<StopDirection, string> = {
  up: "bg-info text-info-foreground",
  down: "bg-warning text-warning-foreground",
};

// Avoid re-requesting static map images across rows once Static Maps API fails or hits quota.
let staticMapUnavailable = false;

export function StopCoordinatePreview({
  latitude,
  longitude,
  oppositeLatitude,
  oppositeLongitude,
  direction,
  stopName,
}: StopCoordinatePreviewProps) {
  const coords = useMemo(
    () => parseCoordinatePair(latitude, longitude),
    [latitude, longitude],
  );
  const oppositeCoords = useMemo(
    () => parseCoordinatePair(oppositeLatitude, oppositeLongitude),
    [oppositeLatitude, oppositeLongitude],
  );
  const thumbnailUrl = useMemo(
    () => (coords && !staticMapUnavailable ? buildStaticMapUrl(coords) : null),
    [coords],
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!coords) {
    return <span className="text-xs text-muted-foreground/60">—</span>;
  }

  const hasFailed = !thumbnailUrl || failedUrl === thumbnailUrl;
  const fullCoordText = `${formatCoordinate(coords.latitude, 6)}, ${formatCoordinate(coords.longitude, 6)}`;
  const compactCoordText = `${formatCoordinate(coords.latitude, 5)}, ${formatCoordinate(coords.longitude, 5)}`;
  const dirLabel = direction === "up" ? "Upward" : "Downward";

  return (
    <>
      <div className="w-[164px] overflow-hidden rounded-md border border-border/70 bg-card shadow-2xs">
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          aria-label={`Open interactive ${dirLabel} map preview for ${stopName}`}
          title="Click to open interactive map"
          className="group relative block h-[68px] w-full cursor-pointer overflow-hidden bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {hasFailed ? (
            <div className="relative flex h-full w-full items-center justify-center bg-surface-tinted">
              <svg
                aria-hidden="true"
                className="absolute inset-0 size-full text-border/50"
                xmlns="http://www.w3.org/2000/svg"
              >
                <defs>
                  <pattern
                    id={`stop-grid-${direction}`}
                    width="18"
                    height="18"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 18 0 L 0 0 0 18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="0.75"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill={`url(#stop-grid-${direction})`} />
              </svg>
              <div className="relative flex flex-col items-center gap-1">
                <span
                  className={cn(
                    "grid size-5 place-items-center rounded-full border border-background shadow-sm transition-transform duration-200 group-hover:scale-110",
                    DIRECTION_PIN_CLASSES[direction],
                  )}
                >
                  <MapPin aria-hidden="true" className="size-3" />
                </span>
                <span className="rounded bg-card/85 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shadow-2xs">
                  View on map
                </span>
              </div>
            </div>
          ) : (
            <>
              <Skeleton className="absolute inset-0 rounded-none" />
              <img
                src={thumbnailUrl}
                alt={`${dirLabel} map preview for ${stopName}`}
                loading="lazy"
                decoding="async"
                onError={() => {
                  staticMapUnavailable = true;
                  setFailedUrl(thumbnailUrl);
                }}
                className="relative h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </>
          )}

          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-1 top-1 grid size-5 place-items-center rounded bg-card/85 text-foreground opacity-0 shadow-xs transition-opacity group-hover:opacity-100"
          >
            <Maximize2 className="size-3" />
          </span>
        </button>

        <div
          className="border-t border-border/60 bg-card px-2 py-1 text-center font-mono text-[11px] tabular-nums text-foreground truncate"
          title={fullCoordText}
        >
          {compactCoordText}
        </div>
      </div>

      {previewOpen && (
        <Suspense fallback={null}>
          <LazyStopCoordinatePreviewDialog
            stopName={stopName}
            direction={direction}
            coordinates={coords}
            oppositeCoordinates={oppositeCoords}
            onClose={() => setPreviewOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
