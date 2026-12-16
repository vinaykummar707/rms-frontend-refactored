import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Maximize2 } from "lucide-react";
import { cn } from "cn";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { googleMapsConfigured } from "@/lib/maps/googleMapsConfig";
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
  const thumbnailUrl = useMemo(() => (coords ? buildStaticMapUrl(coords) : null), [coords]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(
    () => typeof IntersectionObserver === "undefined"
  );

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  if (!coords) {
    return <span className="text-xs text-muted-foreground/60">—</span>;
  }

  const hasFailed = !thumbnailUrl || failedUrl === thumbnailUrl;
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
          {hasFailed ? (
            googleMapsConfigured && isVisible ? (
              <div className="pointer-events-none relative h-full w-full">
                <GoogleMapView
                  key={`thumb-${coords.latitude.toFixed(6)}-${coords.longitude.toFixed(6)}`}
                  defaultCenter={{ lat: coords.latitude, lng: coords.longitude }}
                  defaultZoom={16}
                  gestureHandling="none"
                  zoomControl={false}
                  rotateTiltEnabled={false}
                  clickableIcons={false}
                  renderingType="RASTER"
                  className="h-full w-full"
                />
              </div>
            ) : (
              <div className="flex h-full w-full items-end justify-center pb-2 text-[10px] text-muted-foreground">
                Click to open map
              </div>
            )
          ) : (
            <>
              <Skeleton className="absolute inset-0 rounded-none" />
              <img
                src={thumbnailUrl}
                alt={`${dirLabel} map preview for ${stopName}`}
                loading="lazy"
                decoding="async"
                onError={() => setFailedUrl(thumbnailUrl)}
                className="relative h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </>
          )}

          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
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
