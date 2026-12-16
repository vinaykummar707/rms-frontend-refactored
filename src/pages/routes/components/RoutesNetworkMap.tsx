import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { MapDot, MapMarker, MapPolyline } from "@/components/maps/MapOverlays";
import { EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { GeoBounds, type GeoPosition } from "@/features/routes/utils/geoMath";
import {
  resolveRouteMapData,
  type ResolvedRouteMapData,
} from "@/features/routes/utils/routeMapHelpers";
import { fitMapBounds, flyToPoint } from "@/lib/maps/cameraUtils";
import { getMapSemanticColors, getMapSeriesPalette } from "@/lib/theme/mapColors";
import type { IRoute } from "@/shared/types/route";
import type { IStop } from "@/shared/types/stop";
import { cn } from "cn";
import {
  ArrowLeftRight,
  CircleAlert,
  Eye,
  MapPin,
  Maximize2,
  Pencil,
  Route as RouteIcon,
} from "lucide-react";

type NetworkFilter = "all" | "mapped" | "unmapped";

interface RoutesNetworkMapProps {
  routes: IRoute[];
  catalogStops?: IStop[];
  onPreviewRoute: (route: IRoute) => void;
  onEditRoute?: (routeId: string) => void;
  canManage?: boolean;
  emptyLabel?: string;
}

export function RoutesNetworkMap({
  routes,
  catalogStops = [],
  onPreviewRoute,
  onEditRoute,
  canManage = false,
  emptyLabel = "No routes available to display on the network map.",
}: RoutesNetworkMapProps) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<NetworkFilter>("all");
  const [showAllStopDots, setShowAllStopDots] = useState(true);
  const [highlightReturnDashed, setHighlightReturnDashed] = useState(true);

  const seriesPalette = useMemo(() => getMapSeriesPalette(), []);
  const mapColors = useMemo(() => getMapSemanticColors(), []);

  const resolvedEntries = useMemo(() => {
    return routes.map((route, idx) => {
      const resolved = resolveRouteMapData(route, catalogStops);
      const color = seriesPalette[idx % seriesPalette.length];
      return {
        ...resolved,
        color,
        isMappedComplete: resolved.mappedCount >= 2 && resolved.missingStopNames.length === 0,
        hasMissingStops: resolved.missingStopNames.length > 0 || resolved.mappedCount < 2,
      };
    });
  }, [catalogStops, routes, seriesPalette]);

  const filteredEntries = useMemo(() => {
    if (filterMode === "mapped") return resolvedEntries.filter((e) => !e.hasMissingStops);
    if (filterMode === "unmapped") return resolvedEntries.filter((e) => e.hasMissingStops);
    return resolvedEntries;
  }, [filterMode, resolvedEntries]);

  const mappedRouteCount = useMemo(
    () => resolvedEntries.filter((e) => e.mappedCount >= 2).length,
    [resolvedEntries]
  );
  const unmappedRouteCount = useMemo(
    () => resolvedEntries.filter((e) => e.hasMissingStops).length,
    [resolvedEntries]
  );

  const selectedEntry = useMemo(
    () => filteredEntries.find((e) => e.route.id === selectedRouteId) ?? null,
    [filteredEntries, selectedRouteId]
  );

  const allMappedPoints = useMemo(() => {
    const targets = selectedEntry ? [selectedEntry] : filteredEntries;
    return targets.flatMap((entry) =>
      entry.stops
        .filter((s) => s.coordinates !== null)
        .map((s) => ({
          lat: s.coordinates!.latitude,
          lng: s.coordinates!.longitude,
          name: s.name,
          color: entry.color,
          routeId: entry.route.id,
        }))
    );
  }, [filteredEntries, selectedEntry]);

  const fitNetworkBounds = useCallback(
    (target?: typeof selectedEntry) => {
      const map = mapRef.current;
      if (!map || !mapReady) return;
      const points = target
        ? target.stops
            .filter((s) => s.coordinates !== null)
            .map((s) => ({ lat: s.coordinates!.latitude, lng: s.coordinates!.longitude }))
        : resolvedEntries.flatMap((e) =>
            e.stops
              .filter((s) => s.coordinates !== null)
              .map((s) => ({ lat: s.coordinates!.latitude, lng: s.coordinates!.longitude }))
          );
      if (points.length === 0) return;
      if (points.length === 1) {
        flyToPoint(map, { lat: points[0].lat, lng: points[0].lng }, 13.5, 450);
        return;
      }
      const bounds = new GeoBounds();
      for (const pt of points) bounds.extend([pt.lng, pt.lat]);
      fitMapBounds(map, bounds.toLiteral(), { padding: 64, maxZoom: 14 });
    },
    [mapReady, resolvedEntries]
  );

  useEffect(() => {
    fitNetworkBounds(null);
  }, [fitNetworkBounds]);

  const networkLines = useMemo(
    () =>
      filteredEntries.flatMap((entry) => {
        const positions = entry.stops
          .filter((s) => s.coordinates !== null)
          .map((s): GeoPosition => [s.coordinates!.longitude, s.coordinates!.latitude]);
        if (positions.length < 2) return [];
        const isSelected = selectedEntry?.route.id === entry.route.id;
        const isDimmed = Boolean(selectedEntry && !isSelected);
        return [
          {
            routeId: entry.route.id,
            positions,
            color: entry.color ?? mapColors.primary,
            isReturn: Boolean(entry.route.return),
            width: isSelected ? 5 : 3,
            opacity: isDimmed ? 0.25 : 0.88,
            zIndex: isSelected ? 3 : 2,
          },
        ];
      }),
    [filteredEntries, mapColors.primary, selectedEntry]
  );

  const networkStopDots = useMemo(() => {
    if (!showAllStopDots) return [];
    const seen = new Set<string>();
    const dots: Array<{ key: string; position: { lat: number; lng: number }; color: string }> = [];
    for (const pt of allMappedPoints) {
      const key = `${pt.lat.toFixed(5)},${pt.lng.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      dots.push({ key, position: { lat: pt.lat, lng: pt.lng }, color: pt.color ?? mapColors.primary });
    }
    return dots;
  }, [allMappedPoints, mapColors.primary, showAllStopDots]);

  const handleSelectEntry = (entry: ResolvedRouteMapData & { color: string }) => {
    if (selectedRouteId === entry.route.id) {
      setSelectedRouteId(null);
      fitNetworkBounds(null);
      return;
    }
    setSelectedRouteId(entry.route.id);
    fitNetworkBounds(entry as typeof selectedEntry);
  };

  if (routes.length === 0) {
    return (
      <EmptyState
        icon={<RouteIcon className="size-5 text-muted-foreground" />}
        title="No Routes for Network Map"
        description={emptyLabel}
      />
    );
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:h-[620px] lg:flex-row">
      {/* Left Legend / Route List */}
      <aside className="flex w-full shrink-0 flex-col border-b border-border bg-surface-tinted/40 lg:w-88 lg:border-r lg:border-b-0">
        <div className="space-y-2.5 border-b border-border/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Corridor Network</h2>
            <div className="flex items-center gap-1.5">
              <Badge variant="brand" className="font-mono text-[10px] tabular-nums">
                {mappedRouteCount}/{routes.length} plotted
              </Badge>
              {unmappedRouteCount > 0 && (
                <Badge variant="warning" className="font-mono text-[10px] tabular-nums">
                  {unmappedRouteCount} incomplete
                </Badge>
              )}
            </div>
          </div>

          <ToggleGroup
            value={[filterMode]}
            onValueChange={(vals) => {
              const next = vals[0] as NetworkFilter | undefined;
              if (next) setFilterMode(next);
            }}
            variant="outline"
            size="sm"
            spacing={0}
            className="grid w-full grid-cols-3"
          >
            <ToggleGroupItem value="all" className="text-xs tabular-nums">
              All ({routes.length})
            </ToggleGroupItem>
            <ToggleGroupItem value="mapped" className="text-xs tabular-nums">
              Ready ({routes.length - unmappedRouteCount})
            </ToggleGroupItem>
            <ToggleGroupItem value="unmapped" className="text-xs tabular-nums">
              Gaps ({unmappedRouteCount})
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        <ol className="flex max-h-64 flex-1 flex-col gap-1.5 overflow-y-auto p-2.5 lg:max-h-none">
          {filteredEntries.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No routes match this filter.
            </p>
          ) : (
            filteredEntries.map((entry) => {
              const isSelected = selectedRouteId === entry.route.id;
              return (
                <li key={entry.route.id}>
                  <div
                    className={cn(
                      "flex flex-col gap-1.5 rounded-xl border p-2.5 transition-colors",
                      isSelected
                        ? "border-brand-border bg-brand-subtle/40 shadow-2xs"
                        : "border-border/75 bg-card hover:border-border"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectEntry(entry)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1 size-3 shrink-0 rounded-full border border-background shadow-xs"
                          style={{ backgroundColor: entry.color }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-foreground">
                              {entry.route.route_number}
                            </span>
                            <Badge
                              variant={entry.route.return ? "warning" : "outline"}
                              className="h-4 px-1 text-[9px]"
                            >
                              {entry.route.return ? "Return" : "Outbound"}
                            </Badge>
                            {entry.hasMissingStops && (
                              <Badge variant="warning" className="h-4 gap-0.5 px-1 text-[9px]">
                                <CircleAlert className="size-2.5" />
                                {entry.mappedCount}/{entry.totalCount} GPS
                              </Badge>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                            {entry.route.source} → {entry.route.destination}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="neutral"
                          size="icon-xs"
                          title="Preview full road path & Up/Down comparison"
                          onClick={() => onPreviewRoute(entry.route)}
                        >
                          <Eye className="size-3.5" />
                        </Button>
                        {canManage && onEditRoute && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon-xs"
                            title="Open route in editor"
                            onClick={() => onEditRoute(entry.route.id)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {entry.missingStopNames.length > 0 && (
                      <p className="truncate text-[10px] text-warning">
                        Missing GPS: {entry.missingStopNames.join(", ")}
                      </p>
                    )}
                  </div>
                </li>
              );
            })
          )}
        </ol>
      </aside>

      {/* Right Map Canvas */}
      <div className="relative min-h-[380px] flex-1 bg-surface-sunken">
        {/* Map Overlay Controls */}
        <div className="absolute top-3 right-3 z-30 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card/95 p-1.5 shadow-md backdrop-blur-sm">
          <Button
            type="button"
            size="xs"
            variant={showAllStopDots ? "secondary" : "neutral"}
            onClick={() => setShowAllStopDots((prev) => !prev)}
          >
            <MapPin className="size-3.5" data-icon="inline-start" />
            Stops
          </Button>
          <Button
            type="button"
            size="xs"
            variant={highlightReturnDashed ? "secondary" : "neutral"}
            onClick={() => setHighlightReturnDashed((prev) => !prev)}
          >
            <ArrowLeftRight className="size-3.5" data-icon="inline-start" />
            Dash Return
          </Button>
          <Button
            type="button"
            size="xs"
            variant="neutral"
            onClick={() => {
              setSelectedRouteId(null);
              fitNetworkBounds(null);
            }}
          >
            <Maximize2 className="size-3.5" data-icon="inline-start" />
            Fit All
          </Button>
        </div>

        {allMappedPoints.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6">
            <EmptyState
              icon={<MapPin className="size-5 text-warning" />}
              title="No Mapped Corridors Yet"
              description="None of the currently visible routes have stop GPS coordinates yet."
              className="max-w-md border-none bg-transparent shadow-none"
            />
          </div>
        ) : (
          <GoogleMapView
            mapRef={mapRef}
            defaultCenter={{ lat: allMappedPoints[0].lat, lng: allMappedPoints[0].lng }}
            defaultZoom={11.5}
            onMapReady={() => setMapReady(true)}
          >
            {networkLines.map((line) => (
              <MapPolyline
                key={line.routeId}
                positions={line.positions}
                color={line.color}
                weight={line.width}
                opacity={line.opacity}
                dashed={highlightReturnDashed && line.isReturn}
                zIndex={line.zIndex}
              />
            ))}

            {networkStopDots.map((dot) => (
              <MapDot
                key={dot.key}
                position={dot.position}
                color={dot.color}
                borderColor={mapColors.background}
                size={selectedEntry ? 7 : 5}
                zIndex={4}
              />
            ))}

            {selectedEntry &&
              selectedEntry.stops.map((stop, idx) => {
                if (!stop.coordinates || stop.role === "Via") return null;
                return (
                  <MapMarker
                    key={`${selectedEntry.route.id}-ep-${idx}`}
                    position={{ lat: stop.coordinates.latitude, lng: stop.coordinates.longitude }}
                    anchor="bottom"
                    zIndex={25}
                  >
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[10px] font-bold shadow-sm",
                        stop.role === "Source"
                          ? "border-success bg-success text-success-foreground"
                          : "border-destructive bg-destructive text-destructive-foreground"
                      )}
                    >
                      {stop.role === "Source" ? "Start: " : "End: "}
                      {stop.name}
                    </span>
                  </MapMarker>
                );
              })}
          </GoogleMapView>
        )}

        {selectedEntry && (
          <div className="absolute bottom-3 left-3 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/95 px-3 py-2 text-xs shadow-md backdrop-blur-sm">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: selectedEntry.color }}
            />
            <span className="font-mono font-bold text-foreground">
              {selectedEntry.route.route_number}
            </span>
            <span className="text-muted-foreground">
              ~{selectedEntry.estimatedKm.toFixed(1)} km · {selectedEntry.mappedCount}/
              {selectedEntry.totalCount} stops
            </span>
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={() => onPreviewRoute(selectedEntry.route)}
            >
              Road Preview &amp; Up/Down Compare
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
