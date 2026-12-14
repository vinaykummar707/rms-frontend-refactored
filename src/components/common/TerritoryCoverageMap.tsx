import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LngLatBounds } from "maplibre-gl";
import { Layer, Marker, Source, type MapRef } from "react-map-gl/maplibre";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
import { EmptyState, ErrorState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { DepotTerritorySummary } from "@/features/depots/utils/depotTerritory";
import { getMapSemanticColors, getMapSeriesPalette } from "@/lib/theme/mapColors";
import { cn } from "cn";
import {
  Bus,
  Compass,
  Filter,
  LocateFixed,
  MapPin,
  Maximize2,
  Route as RouteIcon,
  Warehouse,
  X,
} from "lucide-react";

const INDIA_FALLBACK_VIEW = {
  longitude: 77.5946,
  latitude: 12.9716,
  zoom: 5.5,
};

interface TerritoryCoverageMapProps {
  summaries: DepotTerritorySummary[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  activeRegionId?: string | null;
  activeDepotId?: string | null;
  onFilterDepot?: (summary: DepotTerritorySummary) => void;
  onNavigateModule?: (
    module: "routes" | "buses" | "stops" | "depots",
    summary: DepotTerritorySummary
  ) => void;
}

export function TerritoryCoverageMap({
  summaries,
  isLoading = false,
  isError = false,
  onRetry,
  activeRegionId = null,
  activeDepotId = null,
  onFilterDepot,
  onNavigateModule,
}: TerritoryCoverageMapProps) {
  const mapRef = useRef<MapRef | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [focusedDepotId, setFocusedDepotId] = useState<string | null>(activeDepotId);
  const [showStopCoverage, setShowStopCoverage] = useState(true);

  const visibleSummaries = useMemo(() => {
    if (!activeRegionId) return summaries;
    return summaries.filter((s) => s.regionId === activeRegionId);
  }, [activeRegionId, summaries]);

  const locatedSummaries = useMemo(
    () => visibleSummaries.filter((s) => s.centroid !== null),
    [visibleSummaries]
  );

  const unlocatedSummaries = useMemo(
    () => visibleSummaries.filter((s) => s.centroid === null),
    [visibleSummaries]
  );

  const effectiveFocusedSummary = useMemo(() => {
    const candidateId = focusedDepotId ?? activeDepotId;
    if (!candidateId) return null;
    return locatedSummaries.find((s) => s.depotId === candidateId) ?? null;
  }, [activeDepotId, focusedDepotId, locatedSummaries]);

  const regionColorIndex = useMemo(() => {
    const map = new Map<string, number>();
    let idx = 0;
    for (const s of visibleSummaries) {
      if (!map.has(s.regionId)) {
        map.set(s.regionId, idx++);
      }
    }
    return map;
  }, [visibleSummaries]);

  const mapColors = useMemo(() => getMapSemanticColors(), []);
  const seriesPalette = useMemo(() => getMapSeriesPalette(), []);

  const fitAllDepots = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapReady || locatedSummaries.length === 0) return;

    if (locatedSummaries.length === 1 && locatedSummaries[0].centroid) {
      const only = locatedSummaries[0];
      if (only.stopPoints.length > 1) {
        const bounds = new LngLatBounds();
        for (const pt of only.stopPoints) {
          bounds.extend([pt.lng, pt.lat]);
        }
        map.fitBounds(bounds, { padding: 70, maxZoom: 14, duration: 500 });
        return;
      }
      map.easeTo({
        center: [only.centroid!.lng, only.centroid!.lat],
        zoom: 12,
        duration: 500,
      });
      return;
    }

    const bounds = new LngLatBounds();
    for (const s of locatedSummaries) {
      if (s.centroid) bounds.extend([s.centroid.lng, s.centroid.lat]);
    }
    map.fitBounds(bounds, { padding: 72, maxZoom: 13.5, duration: 550 });
  }, [locatedSummaries, mapReady]);

  useEffect(() => {
    fitAllDepots();
  }, [fitAllDepots]);

  const handleSelectDepotPin = (summary: DepotTerritorySummary) => {
    setFocusedDepotId(summary.depotId);
    const map = mapRef.current;
    if (!map || !summary.centroid) return;

    if (summary.stopPoints.length >= 2) {
      const bounds = new LngLatBounds();
      for (const pt of summary.stopPoints) {
        bounds.extend([pt.lng, pt.lat]);
      }
      map.fitBounds(bounds, { padding: 80, maxZoom: 14, duration: 500 });
    } else {
      map.easeTo({
        center: [summary.centroid.lng, summary.centroid.lat],
        zoom: 12.5,
        duration: 500,
      });
    }
  };

  const stopDotsGeoJson = useMemo(() => {
    if (!showStopCoverage) {
      return { type: "FeatureCollection" as const, features: [] };
    }
    const targets = effectiveFocusedSummary ? [effectiveFocusedSummary] : locatedSummaries;
    return {
      type: "FeatureCollection" as const,
      features: targets.flatMap((depot) =>
        depot.stopPoints.map((pt) => ({
          type: "Feature" as const,
          properties: {
            depotId: depot.depotId,
            name: pt.name,
            color:
              seriesPalette[
                (regionColorIndex.get(depot.regionId) ?? 0) % seriesPalette.length
              ],
          },
          geometry: {
            type: "Point" as const,
            coordinates: [pt.lng, pt.lat],
          },
        }))
      ),
    };
  }, [effectiveFocusedSummary, locatedSummaries, regionColorIndex, seriesPalette, showStopCoverage]);

  const spokeLinesGeoJson = useMemo(() => {
    if (!effectiveFocusedSummary?.centroid || !showStopCoverage) {
      return { type: "FeatureCollection" as const, features: [] };
    }
    const { lat: cLat, lng: cLng } = effectiveFocusedSummary.centroid;
    return {
      type: "FeatureCollection" as const,
      features: effectiveFocusedSummary.stopPoints.map((pt) => ({
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "LineString" as const,
          coordinates: [
            [cLng, cLat],
            [pt.lng, pt.lat],
          ],
        },
      })),
    };
  }, [effectiveFocusedSummary, showStopCoverage]);

  if (isLoading) {
    return <Skeleton className="h-[540px] w-full rounded-xl border border-border" />;
  }

  if (isError) {
    return (
      <ErrorState
        title="Failed to load territory map"
        message="Unable to load depot stops, routes, or bus counts for the territory map."
        onRetry={onRetry}
      />
    );
  }

  if (visibleSummaries.length === 0) {
    return (
      <EmptyState
        icon={<Warehouse className="size-5 text-muted-foreground" />}
        title="No Depots to Display"
        description="Create depots and map stop coordinates to inspect regional yard coverage."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-surface">
      {/* Top Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="brand" className="gap-1 tabular-nums">
            <Warehouse className="size-3" />
            {locatedSummaries.length} Mapped {locatedSummaries.length === 1 ? "Depot" : "Depots"}
          </Badge>
          {unlocatedSummaries.length > 0 && (
            <Badge variant="warning" className="gap-1 tabular-nums">
              <MapPin className="size-3" />
              {unlocatedSummaries.length} awaiting stop GPS
            </Badge>
          )}
          <span className="text-muted-foreground">
            Centroids are derived from mapped depot stops & routes. Click any pin to inspect or filter.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={showStopCoverage ? "soft" : "outline"}
            onClick={() => setShowStopCoverage((prev) => !prev)}
          >
            <LocateFixed className="size-3.5" data-icon="inline-start" />
            {showStopCoverage ? "Stop Coverage: On" : "Stop Coverage: Off"}
          </Button>
          {locatedSummaries.length > 0 && (
            <Button type="button" size="xs" variant="outline" onClick={fitAllDepots}>
              <Maximize2 className="size-3.5" data-icon="inline-start" />
              Fit All
            </Button>
          )}
        </div>
      </div>

      {/* Map Canvas Container */}
      <div className="relative h-[520px] w-full overflow-hidden rounded-xl border border-border bg-surface-sunken">
        {locatedSummaries.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6">
            <EmptyState
              icon={<MapPin className="size-5 text-warning" />}
              title="No Mapped Stop Coordinates Yet"
              description="Depots appear on the territory map once stops or routes under those depots have GPS coordinates."
              className="max-w-md border-none bg-transparent shadow-none"
            />
          </div>
        ) : (
          <OpenFreeMap
            ref={mapRef}
            initialViewState={
              locatedSummaries[0]?.centroid
                ? {
                    longitude: locatedSummaries[0].centroid.lng,
                    latitude: locatedSummaries[0].centroid.lat,
                    zoom: 11,
                  }
                : INDIA_FALLBACK_VIEW
            }
            onLoad={() => setMapReady(true)}
            style={{ width: "100%", height: "100%" }}
          >
            <Source id="depot-spokes" type="geojson" data={spokeLinesGeoJson}>
              <Layer
                id="depot-spokes-line"
                type="line"
                paint={{
                  "line-color": mapColors.primary,
                  "line-width": 1.5,
                  "line-opacity": 0.45,
                  "line-dasharray": [3, 2],
                }}
              />
            </Source>

            <Source id="depot-stop-dots" type="geojson" data={stopDotsGeoJson}>
              <Layer
                id="depot-stop-dots-circle"
                type="circle"
                paint={{
                  "circle-radius": effectiveFocusedSummary ? 4.5 : 3.5,
                  "circle-color": ["coalesce", ["get", "color"], mapColors.info],
                  "circle-stroke-width": 1.5,
                  "circle-stroke-color": mapColors.background,
                  "circle-opacity": 0.85,
                }}
              />
            </Source>

            {locatedSummaries.map((summary) => {
              if (!summary.centroid) return null;
              const isSelected = effectiveFocusedSummary?.depotId === summary.depotId;
              return (
                <Marker
                  key={summary.depotId}
                  longitude={summary.centroid.lng}
                  latitude={summary.centroid.lat}
                  anchor="bottom"
                  style={{ zIndex: isSelected ? 30 : 10 }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectDepotPin(summary);
                    }}
                    className={cn(
                      "group flex flex-col items-center gap-1 outline-none transition-transform hover:scale-105",
                      isSelected && "scale-105"
                    )}
                    aria-label={`${summary.depotName} (${summary.busCount} buses, ${summary.routeCount} routes)`}
                  >
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold shadow-md backdrop-blur-xs",
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card/95 text-foreground group-hover:border-brand-border"
                      )}
                    >
                      <Warehouse className="size-3 shrink-0" />
                      <span className="max-w-28 truncate">{summary.depotName}</span>
                      <span
                        className={cn(
                          "rounded px-1 py-0.5 font-mono text-[9px] tabular-nums",
                          isSelected
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-surface-sunken text-muted-foreground"
                        )}
                      >
                        {summary.busCount}B·{summary.routeCount}R
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2.5 rounded-full border-2 border-background shadow-sm",
                        isSelected ? "bg-primary ring-4 ring-primary/25" : "bg-brand-emphasis"
                      )}
                    />
                  </button>
                </Marker>
              );
            })}
          </OpenFreeMap>
        )}

        {/* Selected Depot Operations Card (Semantic Theme-Safe Overlay) */}
        {effectiveFocusedSummary && (
          <div
            role="dialog"
            aria-label={`${effectiveFocusedSummary.depotName} territory summary`}
            className="absolute right-3 bottom-3 z-40 w-[min(22rem,calc(100%-1.5rem))] rounded-xl border border-border bg-card/95 p-3.5 shadow-lg backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Warehouse className="size-4 shrink-0 text-primary" />
                  <h3 className="truncate text-sm font-bold text-foreground">
                    {effectiveFocusedSummary.depotName}
                  </h3>
                </div>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <Compass className="size-3 shrink-0" />
                  <span className="truncate">{effectiveFocusedSummary.regionName}</span>
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Close depot summary"
                onClick={() => setFocusedDepotId(null)}
              >
                <X className="size-3.5" />
              </Button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-border/75 bg-surface-tinted/60 p-2">
                <div className="flex items-center justify-center gap-1 text-[10px] font-medium text-muted-foreground">
                  <Bus className="size-3 text-info" />
                  Buses
                </div>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-foreground">
                  {effectiveFocusedSummary.busCount}
                </p>
                <p className="text-[10px] text-muted-foreground tabular-nums">
                  {effectiveFocusedSummary.activeBusCount} active
                </p>
              </div>

              <div className="rounded-lg border border-border/75 bg-surface-tinted/60 p-2">
                <div className="flex items-center justify-center gap-1 text-[10px] font-medium text-muted-foreground">
                  <RouteIcon className="size-3 text-primary" />
                  Routes
                </div>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-foreground">
                  {effectiveFocusedSummary.routeCount}
                </p>
                <p className="text-[10px] text-muted-foreground">configured</p>
              </div>

              <div className="rounded-lg border border-border/75 bg-surface-tinted/60 p-2">
                <div className="flex items-center justify-center gap-1 text-[10px] font-medium text-muted-foreground">
                  <MapPin className="size-3 text-success" />
                  Stops GPS
                </div>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-foreground">
                  {effectiveFocusedSummary.mappedStopCount}/{effectiveFocusedSummary.stopCount}
                </p>
                <p className="text-[10px] text-muted-foreground">mapped</p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {onFilterDepot && (
                <Button
                  type="button"
                  size="xs"
                  className="flex-1"
                  onClick={() => onFilterDepot(effectiveFocusedSummary)}
                >
                  <Filter className="size-3" data-icon="inline-start" />
                  Filter to Depot
                </Button>
              )}
              {onNavigateModule && (
                <>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onNavigateModule("routes", effectiveFocusedSummary)}
                  >
                    Routes
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onNavigateModule("buses", effectiveFocusedSummary)}
                  >
                    Buses
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onNavigateModule("stops", effectiveFocusedSummary)}
                  >
                    Stops
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Unlocated Depots Strip */}
      {unlocatedSummaries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-surface-tinted/50 px-3 py-2 text-xs">
          <span className="font-medium text-muted-foreground">Depots without stop GPS:</span>
          {unlocatedSummaries.map((s) => (
            <Badge
              key={s.depotId}
              variant="outline"
              className="gap-1 font-normal"
            >
              <span>{s.depotName}</span>
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                ({s.busCount}B · {s.routeCount}R)
              </span>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
