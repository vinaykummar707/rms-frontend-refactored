import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { MapMarker, MapPolyline } from "@/components/maps/MapOverlays";
import { EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { roadRoutingConfigured } from "@/features/routes/services/roadRoutingService";
import { buildJourneyGeometry } from "@/features/routes/utils/journeyGeometry";
import { GeoBounds, type GeoPosition } from "@/features/routes/utils/geoMath";
import { fitMapBounds, flyToPoint } from "@/lib/maps/cameraUtils";
import { formatNavDistance } from "@/features/routes/utils/turnByTurnNavigation";
import {
  buildStopsGeoJson,
  findOppositeDirectionRoute,
  resolveRouteMapData,
} from "@/features/routes/utils/routeMapHelpers";
import { useJourneyRoadRoute } from "@/features/routes/utils/useJourneyRoadRoute";
import { getMapSemanticColors } from "@/lib/theme/mapColors";
import type { IRoute } from "@/shared/types/route";
import type { IStop } from "@/shared/types/stop";
import { cn } from "cn";
import {
  ArrowLeftRight,
  CheckCircle2,
  CircleAlert,
  MapPin,
  Maximize2,
  Pencil,
  Route as RouteIcon,
} from "lucide-react";

const EMPTY_GUIDE_POINTS = new Map();
const EMPTY_GEOMETRY = buildJourneyGeometry([]);

type LineCollection = ReturnType<typeof buildStopsGeoJson> | ReturnType<typeof useJourneyRoadRoute>["line"];

/** Flattens GeoJSON line features into one `[lng, lat]` array per drawn line. */
function toPolylines(collection: LineCollection): GeoPosition[][] {
  return collection.features.flatMap(({ geometry }) =>
    geometry.type === "LineString"
      ? [geometry.coordinates as GeoPosition[]]
      : (geometry.coordinates as GeoPosition[][]),
  );
}

interface RoutePreviewMapDialogProps {
  route: IRoute | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allRoutes?: IRoute[];
  catalogStops?: IStop[];
  onEditRoute?: (routeId: string) => void;
}

export function RoutePreviewMapDialog({
  route,
  open,
  onOpenChange,
  allRoutes = [],
  catalogStops = [],
  onEditRoute,
}: RoutePreviewMapDialogProps) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [compareDirections, setCompareDirections] = useState(false);
  const [focusedStopKey, setFocusedStopKey] = useState<string | null>(null);

  const primaryData = useMemo(() => {
    if (!route) return null;
    return resolveRouteMapData(route, catalogStops);
  }, [catalogStops, route]);

  const oppositeRoute = useMemo(() => {
    if (!route) return null;
    return findOppositeDirectionRoute(route, allRoutes);
  }, [allRoutes, route]);

  const oppositeData = useMemo(() => {
    if (!route || !compareDirections) return null;
    if (oppositeRoute) {
      return resolveRouteMapData(oppositeRoute, catalogStops);
    }
    const targetDir = route.return ? "outbound" : "return";
    return resolveRouteMapData(route, catalogStops, targetDir);
  }, [catalogStops, compareDirections, oppositeRoute, route]);

  const primaryRoad = useJourneyRoadRoute(
    primaryData?.geometry ?? EMPTY_GEOMETRY,
    Boolean(open && primaryData && primaryData.mappedCount >= 2),
    EMPTY_GUIDE_POINTS
  );

  const oppositeRoad = useJourneyRoadRoute(
    oppositeData?.geometry ?? EMPTY_GEOMETRY,
    Boolean(open && compareDirections && oppositeData && oppositeData.mappedCount >= 2),
    EMPTY_GUIDE_POINTS
  );

  const mapColors = useMemo(() => getMapSemanticColors(), []);

  const primaryLines = useMemo(
    () => toPolylines(primaryRoad.line.features.length > 0
      ? primaryRoad.line
      : buildStopsGeoJson(primaryData?.stops ?? [])),
    [primaryData?.stops, primaryRoad.line],
  );

  const oppositeLines = useMemo(() => {
    if (!compareDirections || !oppositeData) return [];
    return toPolylines(oppositeRoad.line.features.length > 0
      ? oppositeRoad.line
      : buildStopsGeoJson(oppositeData.stops));
  }, [compareDirections, oppositeData, oppositeRoad.line]);

  const allMappedPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    for (const s of primaryData?.stops ?? []) {
      if (s.coordinates) pts.push({ lat: s.coordinates.latitude, lng: s.coordinates.longitude });
    }
    for (const s of oppositeData?.stops ?? []) {
      if (s.coordinates) pts.push({ lat: s.coordinates.latitude, lng: s.coordinates.longitude });
    }
    return pts;
  }, [oppositeData?.stops, primaryData?.stops]);

  const fitBoundsToRoute = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapReady || allMappedPoints.length === 0) return;
    if (allMappedPoints.length === 1) {
      flyToPoint(map, allMappedPoints[0], 14, 450);
      return;
    }
    const bounds = new GeoBounds();
    for (const pt of allMappedPoints) {
      bounds.extend(pt);
    }
    fitMapBounds(map, bounds.toLiteral(), { padding: 64, maxZoom: 15 });
  }, [allMappedPoints, mapReady]);

  useEffect(() => {
    if (open) {
      fitBoundsToRoute();
    }
  }, [fitBoundsToRoute, open]);

  if (!route || !primaryData) return null;

  const isPrimaryReturn = Boolean(route.return);
  const primaryTotalMeters = primaryRoad.totalMeters ?? 0;
  const oppositeTotalMeters = oppositeRoad.totalMeters ?? 0;
  const primaryTotalKm =
    primaryTotalMeters > 0
      ? (primaryTotalMeters / 1000).toFixed(2)
      : primaryData.estimatedKm.toFixed(2);
  const oppositeTotalKm = oppositeData
    ? oppositeTotalMeters > 0
      ? (oppositeTotalMeters / 1000).toFixed(2)
      : oppositeData.estimatedKm.toFixed(2)
    : null;

  const focusStopPin = (key: string, lat: number, lng: number) => {
    setFocusedStopKey(key);
    const map = mapRef.current;
    if (!map) return;
    flyToPoint(map, { lat, lng }, Math.max(15, map.getZoom() ?? 15), 450);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setMapReady(false);
          setCompareDirections(false);
          setFocusedStopKey(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex h-[88dvh] max-h-[820px] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="border-b border-border/80 bg-surface-tinted px-5 py-3.5 pr-12">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
                <RouteIcon className="size-4.5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="font-mono text-base font-bold">
                    {route.route_number || "Route Preview"}
                  </DialogTitle>
                  <Badge variant="outline" className="text-[10px] uppercase">
                    V{route.version === "1.0" ? "1" : "2"}
                  </Badge>
                  <Badge variant={isPrimaryReturn ? "warning" : "brand"} className="text-[10px]">
                    {isPrimaryReturn ? "Return (Down)" : "Outbound (Up)"}
                  </Badge>
                  <Badge
                    variant={primaryData.missingStopNames.length === 0 ? "success" : "warning"}
                    className="font-mono text-[10px] tabular-nums"
                  >
                    {primaryData.mappedCount}/{primaryData.totalCount} stops mapped
                  </Badge>
                </div>
                <DialogDescription className="truncate">
                  {route.source || "Source"} → {route.destination || "Destination"}
                  {" · "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {primaryTotalMeters > 0
                      ? formatNavDistance(primaryTotalMeters)
                      : `~${primaryTotalKm} km (straight)`}
                  </span>
                  {(primaryRoad.isRouting || oppositeRoad.isRouting) && (
                    <span className="ml-2 inline-flex items-center gap-1 text-brand-text">
                      <Spinner className="size-3" />
                      Calculating road path…
                    </span>
                  )}
                </DialogDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="xs"
                variant={compareDirections ? "primary" : "neutral"}
                onClick={() => setCompareDirections((prev) => !prev)}
                disabled={allMappedPoints.length === 0}
              >
                <ArrowLeftRight className="size-3.5" data-icon="inline-start" />
                {compareDirections ? "Hide Up vs Down" : "Compare Up vs Down"}
              </Button>
              {allMappedPoints.length > 0 && (
                <Button type="button" size="xs" variant="neutral" onClick={fitBoundsToRoute}>
                  <Maximize2 className="size-3.5" data-icon="inline-start" />
                  Fit Route
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        {/* Body: Split Map + Stop List */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Map Pane */}
          <div className="relative min-h-[280px] flex-1 bg-surface-sunken">
            {allMappedPoints.length === 0 ? (
              <div className="flex h-full items-center justify-center p-6">
                <EmptyState
                  icon={<MapPin className="size-5 text-warning" />}
                  title="No Stop Coordinates Mapped"
                  description="Assign GPS coordinates to stops in the Stops directory or inside the V2 Route Editor to preview the road polyline."
                  className="max-w-md border-none bg-transparent shadow-none"
                />
              </div>
            ) : (
              <GoogleMapView
                mapRef={mapRef}
                defaultCenter={{ lat: allMappedPoints[0].lat, lng: allMappedPoints[0].lng }}
                defaultZoom={12}
                onMapReady={() => setMapReady(true)}
              >
                {/* Opposite Direction Comparison Path */}
                {compareDirections &&
                  oppositeLines.map((positions, index) => (
                    <MapPolyline
                      key={`opposite-${index}`}
                      positions={positions}
                      color={mapColors.info}
                      weight={4}
                      opacity={0.8}
                      dashed
                      zIndex={1}
                    />
                  ))}

                {/* Primary Route Path */}
                {primaryLines.map((positions, index) => (
                  <MapPolyline
                    key={`primary-${index}`}
                    positions={positions}
                    color={mapColors.primary}
                    weight={5}
                    opacity={0.9}
                    dashed={primaryRoad.line.features.length === 0}
                    zIndex={2}
                  />
                ))}

                {/* Opposite Direction Pins */}
                {compareDirections &&
                  oppositeData?.stops.map((stop, idx) => {
                    if (!stop.coordinates) return null;
                    const pinKey = `opp-${idx}`;
                    const isFocused = focusedStopKey === pinKey;
                    return (
                      <MapMarker
                        key={pinKey}
                        position={{ lat: stop.coordinates.latitude, lng: stop.coordinates.longitude }}
                        anchor="bottom"
                        zIndex={isFocused ? 25 : 8}
                        clickable
                      >
                        <button
                          type="button"
                          onClick={() =>
                            focusStopPin(
                              pinKey,
                              stop.coordinates!.latitude,
                              stop.coordinates!.longitude
                            )
                          }
                          className={cn(
                            "flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shadow-sm transition-transform hover:scale-110",
                            isFocused
                              ? "border-info bg-info text-info-foreground"
                              : "border-info/70 bg-card/95 text-info"
                          )}
                          title={`${oppositeData.direction === "return" ? "Down" : "Up"}: ${stop.name}`}
                        >
                          <span className="font-mono">
                            {oppositeData.direction === "return" ? "D" : "U"}
                            {idx + 1}
                          </span>
                        </button>
                      </MapMarker>
                    );
                  })}

                {/* Primary Direction Pins */}
                {primaryData.stops.map((stop, idx) => {
                  if (!stop.coordinates) return null;
                  const pinKey = `pri-${idx}`;
                  const isFocused = focusedStopKey === pinKey;
                  const isEndpoint = stop.role !== "Via";
                  return (
                    <MapMarker
                      key={pinKey}
                      position={{ lat: stop.coordinates.latitude, lng: stop.coordinates.longitude }}
                      anchor="bottom"
                      zIndex={isFocused ? 30 : isEndpoint ? 20 : 12}
                      clickable
                    >
                      <button
                        type="button"
                        onClick={() =>
                          focusStopPin(
                            pinKey,
                            stop.coordinates!.latitude,
                            stop.coordinates!.longitude
                          )
                        }
                        className={cn(
                          "group flex flex-col items-center gap-0.5 outline-none transition-transform hover:scale-105",
                          isFocused && "scale-110"
                        )}
                      >
                        <span className="max-w-28 truncate rounded border border-border bg-card/95 px-1.5 py-0.5 text-[10px] font-semibold text-foreground shadow-xs">
                          {stop.name}
                        </span>
                        <span
                          className={cn(
                            "flex size-5 items-center justify-center rounded-full border-2 border-background text-[10px] font-bold tabular-nums shadow-md",
                            stop.role === "Source"
                              ? "bg-success text-success-foreground"
                              : stop.role === "Destination"
                                ? "bg-destructive text-destructive-foreground"
                                : "bg-primary text-primary-foreground"
                          )}
                        >
                          {idx + 1}
                        </span>
                      </button>
                    </MapMarker>
                  );
                })}
              </GoogleMapView>
            )}

            {/* Comparison Legend Overlay */}
            {compareDirections && oppositeData && (
              <div className="absolute bottom-3 left-3 z-30 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/95 px-3 py-2 text-xs shadow-md backdrop-blur-sm">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span className="h-1 w-4 rounded-full bg-primary" />
                  {isPrimaryReturn ? "Return (Selected)" : "Outbound (Up)"} · {primaryTotalKm} km
                </span>
                <span className="text-muted-foreground">vs</span>
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-info" />
                  {oppositeRoute ? oppositeRoute.route_number : isPrimaryReturn ? "Outbound (Synthesized)" : "Return (Down Pins)"} · {oppositeTotalKm} km
                </span>
              </div>
            )}
          </div>

          {/* Right Ordered Stops Sidebar */}
          <aside className="flex w-full shrink-0 flex-col border-t border-border bg-card lg:w-80 lg:border-t-0 lg:border-l">
            <div className="flex items-center justify-between border-b border-border/80 px-4 py-3">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Ordered Stops ({primaryData.stops.length})
                </h3>
                {!roadRoutingConfigured && (
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    Showing direct geometry (Google Maps API key unset)
                  </p>
                )}
              </div>
              {primaryData.missingStopNames.length > 0 && (
                <Badge variant="warning" className="text-[10px]">
                  {primaryData.missingStopNames.length} unmapped
                </Badge>
              )}
            </div>

            <ol className="flex-1 divide-y divide-border/60 overflow-y-auto px-3 py-1">
              {primaryData.stops.map((stop, idx) => {
                const pinKey = `pri-${idx}`;
                const isFocused = focusedStopKey === pinKey;
                const oppStop = compareDirections
                  ? oppositeData?.stops.find(
                      (o) => o.name.trim().toLowerCase() === stop.name.trim().toLowerCase()
                    )
                  : null;
                const hasDiffOppCoords =
                  Boolean(stop.coordinates && oppStop?.coordinates) &&
                  (Math.abs(stop.coordinates!.latitude - oppStop!.coordinates!.latitude) > 0.00005 ||
                    Math.abs(stop.coordinates!.longitude - oppStop!.coordinates!.longitude) > 0.00005);

                return (
                  <li key={`${stop.name}-${idx}`} className="py-2">
                    <button
                      type="button"
                      disabled={!stop.coordinates}
                      onClick={() =>
                        stop.coordinates &&
                        focusStopPin(pinKey, stop.coordinates.latitude, stop.coordinates.longitude)
                      }
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-60",
                        isFocused
                          ? "border-brand-border bg-brand-subtle/50"
                          : "border-transparent hover:border-border hover:bg-surface-hover"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                          stop.role === "Source"
                            ? "bg-success-subtle text-success-subtle-foreground"
                            : stop.role === "Destination"
                              ? "bg-destructive-subtle text-destructive-subtle-foreground"
                              : "bg-surface-sunken text-muted-foreground"
                        )}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-xs font-semibold text-foreground">
                            {stop.name}
                          </span>
                          <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px] uppercase">
                            {stop.role}
                          </Badge>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          {stop.coordinates ? (
                            <span className="inline-flex items-center gap-1 font-mono text-muted-foreground tabular-nums">
                              <CheckCircle2 className="size-2.5 text-success" />
                              {stop.coordinates.latitude.toFixed(4)}, {stop.coordinates.longitude.toFixed(4)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-warning">
                              <CircleAlert className="size-2.5" />
                              Missing GPS
                            </span>
                          )}
                          {compareDirections && oppStop && (
                            <Badge
                              variant={
                                !oppStop.coordinates
                                  ? "warning"
                                  : hasDiffOppCoords
                                    ? "info"
                                    : "secondary"
                              }
                              className="h-4 px-1 text-[9px]"
                            >
                              {!oppStop.coordinates
                                ? "Opp: Missing"
                                : hasDiffOppCoords
                                  ? "Opp: Separate Pin"
                                  : "Opp: Same Pin"}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>
        </div>

        <DialogFooter className="mx-0 mb-0 border-t border-border/80 bg-surface-tinted px-5 py-3">
          <Button type="button" variant="neutral" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {onEditRoute && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                onEditRoute(route.id);
              }}
            >
              <Pencil className="size-3.5" data-icon="inline-start" />
              Open in Route Editor
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
