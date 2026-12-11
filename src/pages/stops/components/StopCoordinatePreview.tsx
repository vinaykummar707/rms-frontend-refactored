import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Maximize2 } from "lucide-react";
import { cn } from "cn";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatCoordinate,
  parseCoordinatePair,
  type StopDirection,
} from "@/features/stops/utils/coordinates";
import {
  getCachedMapSnapshot,
  getSnapshotCacheKey,
  requestMapSnapshot,
  retainMapSnapshotter,
} from "@/features/stops/utils/mapSnapshotQueue";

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
  const coordKey = coords ? getSnapshotCacheKey(coords) : null;
  const cachedInitial = coords ? getCachedMapSnapshot(coords) : null;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [snapshotState, setSnapshotState] = useState<{
    key: string | null;
    url: string | null;
    failed: boolean;
  }>({
    key: coordKey,
    url: cachedInitial,
    failed: false,
  });

  useEffect(() => {
    if (!coords || !coordKey) return;
    const release = retainMapSnapshotter();
    let cancelled = false;

    const loadSnapshot = () => {
      const cached = getCachedMapSnapshot(coords);
      if (cached) {
        setSnapshotState({ key: coordKey, url: cached, failed: false });
        return;
      }
      void requestMapSnapshot(coords).then((url) => {
        if (cancelled) return;
        setSnapshotState({ key: coordKey, url, failed: !url });
      });
    };

    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      loadSnapshot();
      return () => {
        cancelled = true;
        release();
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          loadSnapshot();
        }
      },
      { rootMargin: "150px" },
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
      release();
    };
  }, [coordKey, coords]);

  if (!coords) {
    return <span className="text-xs text-muted-foreground/60">—</span>;
  }

  const activeUrl =
    snapshotState.key === coordKey ? snapshotState.url : cachedInitial;
  const hasFailed = snapshotState.key === coordKey && snapshotState.failed;
  const fullCoordText = `${formatCoordinate(coords.latitude, 6)}, ${formatCoordinate(coords.longitude, 6)}`;
  const compactCoordText = `${formatCoordinate(coords.latitude, 5)}, ${formatCoordinate(coords.longitude, 5)}`;
  const dirLabel = direction === "up" ? "Upward" : "Downward";

  return (
    <>
      <div
        ref={containerRef}
        className="w-[164px] overflow-hidden rounded-md border border-border/70 bg-card shadow-2xs"
      >
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          aria-label={`Open interactive ${dirLabel} map preview for ${stopName}`}
          title="Click to open interactive map"
          className="group relative block h-[68px] w-full cursor-pointer overflow-hidden bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {activeUrl ? (
            <img
              src={activeUrl}
              alt={`${dirLabel} map preview for ${stopName}`}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
          ) : hasFailed ? (
            <div className="grid h-full w-full place-items-center text-[10px] text-muted-foreground">
              Click to open map
            </div>
          ) : (
            <Skeleton className="h-full w-full rounded-none" />
          )}

          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <span
              className={cn(
                "grid size-5 place-items-center rounded-full border border-background shadow-sm",
                DIRECTION_PIN_CLASSES[direction],
              )}
            >
              <MapPin aria-hidden="true" className="size-3" />
            </span>
          </div>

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
