import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { MapMarker, MapPolyline } from "@/components/maps/MapOverlays";
import { EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  DetailFieldGrid,
  DetailFieldRow,
  DetailMetricGrid,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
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
import { formatDate } from "@/shared/utils/dateUtils";
import type { IRoute } from "@/shared/types/route";
import type { IStop } from "@/shared/types/stop";
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Calendar,
  Compass,
  Copy,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Monitor,
  Navigation,
  Pencil,
  Route as RouteIcon,
  Tag,
  Trash2,
  User as UserIcon,
} from "lucide-react";

const EMPTY_GUIDE_POINTS = new Map();
const EMPTY_GEOMETRY = buildJourneyGeometry([]);

const BOARD_SLIDES_CHART_CONFIG = {
  slides: { label: "Slides", color: "var(--primary)" },
} satisfies ChartConfig;

const LEG_DISTANCE_CHART_CONFIG = {
  distanceKm: { label: "Leg Distance (km)", color: "var(--primary)" },
} satisfies ChartConfig;

function countBoardSlides(raw: unknown): number {
  if (!raw) return 0;
  if (Array.isArray(raw)) return raw.length;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

type LineCollection =
  | ReturnType<typeof buildStopsGeoJson>
  | ReturnType<typeof useJourneyRoadRoute>["line"];

function toPolylines(collection: LineCollection): GeoPosition[][] {
  return collection.features.flatMap(({ geometry }) =>
    geometry.type === "LineString"
      ? [geometry.coordinates as GeoPosition[]]
      : (geometry.coordinates as GeoPosition[][])
  );
}

interface RouteDetailWorkspaceProps {
  route: IRoute | null;
  allRoutes: IRoute[];
  catalogStops?: IStop[];
  canManage: boolean;
  canUsePAS: boolean;
  onEdit: (routeId: string) => void;
  onDuplicate: (routeId: string, suffix?: string) => void;
  onReturn: (routeId: string, suffix?: string) => void;
  onDelete: (route: IRoute) => void;
  emptyAction?: React.ReactNode;
}

export function RouteDetailWorkspace({
  route,
  allRoutes,
  catalogStops = [],
  canManage,
  canUsePAS,
  onEdit,
  onDuplicate,
  onReturn,
  onDelete,
  emptyAction,
}: RouteDetailWorkspaceProps) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [compareDirections, setCompareDirections] = useState(false);
  const [focusedStopKey, setFocusedStopKey] = useState<string | null>(null);
  const [prevRouteId, setPrevRouteId] = useState(route?.id);

  if (route?.id !== prevRouteId) {
    setPrevRouteId(route?.id);
    setCompareDirections(false);
    setFocusedStopKey(null);
  }

  const primaryData = useMemo(() => {
    if (!route || !canUsePAS) return null;
    return resolveRouteMapData(route, catalogStops);
  }, [catalogStops, route, canUsePAS]);

  const oppositeRoute = useMemo(() => {
    if (!route || !canUsePAS) return null;
    return findOppositeDirectionRoute(route, allRoutes);
  }, [allRoutes, route, canUsePAS]);

  const oppositeData = useMemo(() => {
    if (!route || !canUsePAS || !compareDirections) return null;
    if (oppositeRoute) {
      return resolveRouteMapData(oppositeRoute, catalogStops);
    }
    const targetDir = route.return ? "outbound" : "return";
    return resolveRouteMapData(route, catalogStops, targetDir);
  }, [catalogStops, compareDirections, oppositeRoute, route, canUsePAS]);

  const primaryRoad = useJourneyRoadRoute(
    primaryData?.geometry ?? EMPTY_GEOMETRY,
    Boolean(canUsePAS && primaryData && primaryData.mappedCount >= 2),
    EMPTY_GUIDE_POINTS
  );

  const oppositeRoad = useJourneyRoadRoute(
    oppositeData?.geometry ?? EMPTY_GEOMETRY,
    Boolean(
      canUsePAS &&
        compareDirections &&
        oppositeData &&
        oppositeData.mappedCount >= 2
    ),
    EMPTY_GUIDE_POINTS
  );

  const mapColors = useMemo(() => getMapSemanticColors(), []);

  const primaryLines = useMemo(
    () =>
      toPolylines(
        primaryRoad.line.features.length > 0
          ? primaryRoad.line
          : buildStopsGeoJson(primaryData?.stops ?? [])
      ),
    [primaryData?.stops, primaryRoad.line]
  );

  const oppositeLines = useMemo(() => {
    if (!compareDirections || !oppositeData) return [];
    return toPolylines(
      oppositeRoad.line.features.length > 0
        ? oppositeRoad.line
        : buildStopsGeoJson(oppositeData.stops)
    );
  }, [compareDirections, oppositeData, oppositeRoad.line]);

  const allMappedPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    for (const s of primaryData?.stops ?? []) {
      if (s.coordinates) {
        pts.push({
          lat: s.coordinates.latitude,
          lng: s.coordinates.longitude,
        });
      }
    }
    for (const s of oppositeData?.stops ?? []) {
      if (s.coordinates) {
        pts.push({
          lat: s.coordinates.latitude,
          lng: s.coordinates.longitude,
        });
      }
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
    fitMapBounds(map, bounds.toLiteral(), { padding: 56, maxZoom: 15 });
  }, [allMappedPoints, mapReady]);

  useEffect(() => {
    fitBoundsToRoute();
  }, [fitBoundsToRoute]);

  const focusStopPin = (key: string, lat: number, lng: number) => {
    setFocusedStopKey(key);
    const map = mapRef.current;
    if (!map) return;
    flyToPoint(map, { lat, lng }, Math.max(15, map.getZoom() ?? 15), 450);
  };

  const isV1 = route?.version === "1.0";
  const isReturn = Boolean(route?.return);
  const displayRouteNumber = route
    ? route.is_split_route
      ? `${route.route_number_1 || ""}${route.separation || "-"}${route.route_number_2 || ""}`
      : route.route_number || "Untitled Route"
    : undefined;

  const primaryTotalMeters = primaryRoad.totalMeters ?? 0;
  const primaryTotalKm =
    primaryTotalMeters > 0
      ? (primaryTotalMeters / 1000).toFixed(2)
      : primaryData
        ? primaryData.estimatedKm.toFixed(2)
        : null;

  const boardSlideData = useMemo(() => {
    if (!route) return [];
    const boards = [
      { board: "Front", slides: countBoardSlides(route.front), color: "var(--primary)" },
      { board: "Rear", slides: countBoardSlides(route.rear), color: "var(--info)" },
      { board: "Side A", slides: countBoardSlides(route.side), color: "var(--success)" },
      { board: "Side B", slides: countBoardSlides(route.side_b), color: "var(--chart-2)" },
      { board: "In Bus", slides: countBoardSlides(route.internal), color: "var(--warning)" },
    ];
    return boards.map((b) => ({
      ...b,
      fill: b.slides > 0 ? b.color : "var(--muted)",
    }));
  }, [route]);

  const totalBoardSlides = useMemo(
    () => boardSlideData.reduce((sum, item) => sum + item.slides, 0),
    [boardSlideData]
  );

  const legDistanceData = useMemo(() => {
    if (!primaryData || primaryData.stops.length < 2) return [];
    const legs: Array<{
      leg: string;
      corridor: string;
      distanceKm: number;
      meters: number;
      fill: string;
    }> = [];
    for (let i = 1; i < primaryData.stops.length; i++) {
      const prev = primaryData.stops[i - 1];
      const curr = primaryData.stops[i];
      const roadMeters = primaryRoad.legs[i];
      let meters = typeof roadMeters === "number" && roadMeters > 0 ? roadMeters : 0;
      if (meters === 0 && prev.coordinates && curr.coordinates) {
        meters = haversineMeters(
          prev.coordinates.latitude,
          prev.coordinates.longitude,
          curr.coordinates.latitude,
          curr.coordinates.longitude
        );
      }
      if (meters > 0) {
        const km = Number((meters / 1000).toFixed(2));
        legs.push({
          leg: `L${i}`,
          corridor: `${prev.name} → ${curr.name}`,
          distanceKm: km,
          meters: Math.round(meters),
          fill:
            meters <= 500
              ? "var(--info)"
              : meters <= 2000
                ? "var(--primary)"
                : "var(--warning)",
        });
      }
    }
    return legs;
  }, [primaryData, primaryRoad.legs]);

  const avgLegKm = useMemo(() => {
    if (legDistanceData.length === 0) return 0;
    const sum = legDistanceData.reduce((acc, item) => acc + item.distanceKm, 0);
    return Number((sum / legDistanceData.length).toFixed(2));
  }, [legDistanceData]);

  return (
    <DetailWorkspacePanel
      mode="view"
      isEmpty={!route}
      emptyIcon={<RouteIcon className="size-5 text-muted-foreground" />}
      emptyTitle="Select a route"
      emptyDescription="Choose a route from the left list to inspect its origin, destination, via stops, live road preview map, and route actions."
      emptyAction={emptyAction}
      icon={<RouteIcon />}
      title={
        displayRouteNumber ? (
          <span className="font-mono">{displayRouteNumber}</span>
        ) : undefined
      }
      subtitle={
        route
          ? `${route.source || "Origin"} → ${route.destination || "Destination"}`
          : undefined
      }
      badges={
        route && (
          <>
            <Badge variant={isV1 ? "warning" : "brand"}>
              {isV1 ? (
                <>
                  <Tag data-icon="inline-start" />
                  V1
                </>
              ) : (
                <>
                  <Layers data-icon="inline-start" />
                  V2
                </>
              )}
            </Badge>
            <Badge variant={isReturn ? "warning" : "secondary"}>
              {isReturn ? "Return (Down)" : "Outbound (Up)"}
            </Badge>
          </>
        )
      }
      actions={
        route &&
        canManage && (
          <>
            <Button size="sm" onClick={() => onEdit(route.id)}>
              <Pencil data-icon="inline-start" />
              Edit Route
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onDuplicate(route.id, "D")}
              title="Duplicate route"
            >
              <Copy data-icon="inline-start" />
              Duplicate
            </Button>
            {!isReturn && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onReturn(route.id, "(Return)")}
                title="Create return direction route"
              >
                <ArrowLeftRight data-icon="inline-start" />
                Return
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              onClick={() => onDelete(route)}
            >
              <Trash2 data-icon="inline-start" />
              Delete
            </Button>
          </>
        )
      }
    >
      {route && (
        <>
          {/* Transit Corridor Visual Banner */}
          <div className="overflow-hidden rounded-xl border border-brand-border/75 bg-surface-tinted p-4 shadow-surface">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-success/35 bg-success-subtle text-success-subtle-foreground">
                    <Navigation className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Origin
                    </span>
                    <span className="block truncate text-sm font-bold text-foreground">
                      {route.source || "Origin"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="hidden h-px w-6 bg-brand-border sm:block" />
                  {route.via ? (
                    <Badge variant="brand" className="max-w-[200px] truncate text-[10px]">
                      Via {route.via}
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">
                      Direct
                    </Badge>
                  )}
                  <ArrowRight className="size-4 shrink-0 text-brand-text" />
                </div>

                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground">
                    <MapPin className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Destination
                    </span>
                    <span className="block truncate text-sm font-bold text-foreground">
                      {route.destination || "Destination"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="rounded-lg border border-brand-border/80 bg-card px-3 py-1 font-mono text-sm font-bold text-brand-text shadow-2xs">
                  {displayRouteNumber}
                </span>
              </div>
            </div>
          </div>

          <DetailMetricGrid
            items={[
              {
                label: "Engine Version",
                value: isV1 ? "V1 Legacy" : "V2 Modern",
                caption: isV1 ? "Classic signboard format" : "Multi-zone & PAS ready",
                icon: isV1 ? <Tag /> : <Layers />,
                tone: isV1 ? "warning" : "brand",
              },
              {
                label: "Direction",
                value: isReturn ? "Return (Down)" : "Outbound (Up)",
                caption: route.via ? `Via ${route.via}` : "Direct corridor",
                icon: <ArrowLeftRight />,
                tone: isReturn ? "warning" : "info",
              },
              ...(canUsePAS && primaryData
                ? [
                    {
                      label: "GPS Coverage",
                      value: `${primaryData.mappedCount} / ${primaryData.totalCount}`,
                      caption:
                        primaryTotalMeters > 0
                          ? formatNavDistance(primaryTotalMeters)
                          : primaryTotalKm
                            ? `~${primaryTotalKm} km estimated`
                            : "Stops mapped",
                      icon: <MapPin />,
                      tone:
                        primaryData.mappedCount > 0 &&
                        primaryData.mappedCount === primaryData.totalCount
                          ? ("success" as const)
                          : ("info" as const),
                    },
                  ]
                : []),
              {
                label: "Created On",
                value: formatDate(route.created_at),
                caption: route.created_by_user?.email || "System",
                icon: <Calendar />,
                tone: "neutral",
              },
            ]}
          />

          <DetailSection
            title="Route Specification"
            description="Origin, destination, intermediate via path, and display metadata."
            icon={<RouteIcon />}
            tone="brand"
          >
            <DetailFieldGrid columns={3}>
              <DetailFieldRow
                label="Route Number"
                value={displayRouteNumber}
                icon={<RouteIcon />}
                tone="brand"
                mono
              />
              <DetailFieldRow
                label="Source / Origin"
                value={route.source || "—"}
                icon={<Navigation />}
                tone="success"
              />
              <DetailFieldRow
                label="Destination"
                value={route.destination || "—"}
                icon={<MapPin />}
                tone="info"
              />
              <DetailFieldRow
                label="Via Corridor"
                value={route.via || "Direct"}
                icon={<Compass />}
              />
              <DetailFieldRow
                label="Created By"
                value={route.created_by_user?.email || "System"}
                icon={<UserIcon />}
              />
              <DetailFieldRow
                label="Created On"
                value={formatDate(route.created_at)}
                icon={<Calendar />}
              />
            </DetailFieldGrid>
          </DetailSection>

          {/* Route Analytics: 5-Board Slide Coverage + Inter-Stop Leg Distance Profile */}
          <div
            className={cn(
              "grid grid-cols-1 gap-5",
              canUsePAS && legDistanceData.length > 0 && "lg:grid-cols-2"
            )}
          >
            <DetailSection
              title="5-Board LED Slide Coverage"
              description="Configured slide count per signboard display (Front, Rear, Side A, Side B, In Bus)."
              icon={<Monitor />}
              tone="brand"
              actions={
                <Badge variant="brand" className="font-mono text-[10px] tabular-nums">
                  {totalBoardSlides} slides
                </Badge>
              }
            >
              <ChartContainer
                config={BOARD_SLIDES_CHART_CONFIG}
                className="h-[200px] w-full aspect-auto"
              >
                <BarChart
                  data={boardSlideData}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="board"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    fontSize={11}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="slides" radius={[6, 6, 0, 0]} maxBarSize={42}>
                    {boardSlideData.map((entry) => (
                      <Cell key={entry.board} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
            </DetailSection>

            {canUsePAS && legDistanceData.length > 0 && (
              <DetailSection
                title="Inter-Stop Leg Distance Profile"
                description="Distance per leg (≤0.5 km short, 0.5–2 km standard, >2 km long corridor)."
                icon={<BarChart3 />}
                tone="info"
                actions={
                  <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                    Avg {avgLegKm} km/leg
                  </Badge>
                }
              >
                <ChartContainer
                  config={LEG_DISTANCE_CHART_CONFIG}
                  className="h-[200px] w-full aspect-auto"
                >
                  <BarChart
                    data={legDistanceData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="leg"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          labelFormatter={(_, payload) =>
                            String(
                              (
                                payload?.[0]?.payload as
                                  | { corridor?: string }
                                  | undefined
                              )?.corridor ?? ""
                            )
                          }
                        />
                      }
                    />
                    {avgLegKm > 0 && (
                      <ReferenceLine
                        y={avgLegKm}
                        stroke="var(--muted-foreground)"
                        strokeDasharray="4 4"
                        strokeOpacity={0.75}
                      />
                    )}
                    <Bar
                      dataKey="distanceKm"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    >
                      {legDistanceData.map((entry) => (
                        <Cell key={entry.leg} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              </DetailSection>
            )}
          </div>

          {canUsePAS && primaryData && (
            <DetailSection
              title="Live Route Map & Waypoints"
              description={
                primaryTotalMeters > 0
                  ? `${primaryData.mappedCount}/${primaryData.totalCount} stops mapped · ${formatNavDistance(primaryTotalMeters)}`
                  : `${primaryData.mappedCount}/${primaryData.totalCount} stops mapped${
                      primaryTotalKm ? ` · ~${primaryTotalKm} km` : ""
                    }`
              }
              icon={<MapIcon />}
              tone="info"
              actions={
                <div className="flex items-center gap-1.5">
                  {(primaryRoad.isRouting || oppositeRoad.isRouting) && (
                    <span className="inline-flex items-center gap-1 text-xs text-brand-text">
                      <Spinner />
                      Routing…
                    </span>
                  )}
                  <Button
                    type="button"
                    size="xs"
                    variant={compareDirections ? "primary" : "neutral"}
                    onClick={() => setCompareDirections((prev) => !prev)}
                    disabled={allMappedPoints.length === 0}
                  >
                    <ArrowLeftRight data-icon="inline-start" />
                    {compareDirections ? "Hide Comparison" : "Compare Up vs Down"}
                  </Button>
                  {allMappedPoints.length > 0 && (
                    <Button
                      type="button"
                      size="xs"
                      variant="neutral"
                      onClick={fitBoundsToRoute}
                    >
                      <Maximize2 data-icon="inline-start" />
                      Fit Route
                    </Button>
                  )}
                </div>
              }
              contentClassName="p-0"
            >
              <div className="grid grid-cols-3 divide-x divide-border/70">
                <div className="relative col-span-2 h-[380px] bg-surface-sunken">
                  {allMappedPoints.length === 0 ? (
                    <div className="flex h-full items-center justify-center p-6">
                      <EmptyState
                        icon={<MapPin className="size-5 text-warning" />}
                        title="No Stop Coordinates Mapped"
                        description="Assign GPS coordinates to stops in the Stops directory or inside the V2 Route Editor to preview the road polyline."
                        className="max-w-sm border-none bg-transparent shadow-none"
                      />
                    </div>
                  ) : (
                    <GoogleMapView
                      mapRef={mapRef}
                      defaultCenter={{
                        lat: allMappedPoints[0].lat,
                        lng: allMappedPoints[0].lng,
                      }}
                      defaultZoom={12}
                      onMapReady={() => setMapReady(true)}
                    >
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

                      {compareDirections &&
                        oppositeData?.stops.map((stop, idx) => {
                          if (!stop.coordinates) return null;
                          const pinKey = `opp-${idx}`;
                          const isFocused = focusedStopKey === pinKey;
                          return (
                            <MapMarker
                              key={pinKey}
                              position={{
                                lat: stop.coordinates.latitude,
                                lng: stop.coordinates.longitude,
                              }}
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
                                  "flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shadow-sm",
                                  isFocused
                                    ? "border-info bg-info text-info-foreground"
                                    : "border-info/70 bg-card/95 text-info"
                                )}
                              >
                                <span className="font-mono">
                                  {oppositeData.direction === "return"
                                    ? "D"
                                    : "U"}
                                  {idx + 1}
                                </span>
                              </button>
                            </MapMarker>
                          );
                        })}

                      {primaryData.stops.map((stop, idx) => {
                        if (!stop.coordinates) return null;
                        const pinKey = `pri-${idx}`;
                        const isFocused = focusedStopKey === pinKey;
                        const isEndpoint = stop.role !== "Via";
                        return (
                          <MapMarker
                            key={pinKey}
                            position={{
                              lat: stop.coordinates.latitude,
                              lng: stop.coordinates.longitude,
                            }}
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
                                "flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold shadow-sm",
                                isFocused || isEndpoint
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-brand-border bg-card text-foreground"
                              )}
                            >
                              <span className="font-mono">{idx + 1}</span>
                            </button>
                          </MapMarker>
                        );
                      })}
                    </GoogleMapView>
                  )}
                </div>

                {/* Ordered Stop Sequence */}
                <div className="flex h-[380px] flex-col overflow-hidden bg-card">
                  <div className="shrink-0 border-b border-border/80 bg-card px-3 py-2 text-xs font-semibold text-foreground">
                    Stop Sequence ({primaryData.stops.length})
                  </div>
                  <div className="flex-1 overflow-y-auto p-2">
                    {primaryData.stops.length === 0 ? (
                      <p className="p-2 text-xs text-muted-foreground">
                        No stops recorded for this route.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {primaryData.stops.map((stop, idx) => {
                          const pinKey = `pri-${idx}`;
                          const hasCoords = Boolean(stop.coordinates);
                          return (
                            <button
                              key={`${stop.name}-${idx}`}
                              type="button"
                              disabled={!hasCoords}
                              onClick={() => {
                                if (stop.coordinates) {
                                  focusStopPin(
                                    pinKey,
                                    stop.coordinates.latitude,
                                    stop.coordinates.longitude
                                  );
                                }
                              }}
                              className={cn(
                                "flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors",
                                focusedStopKey === pinKey
                                  ? "border-brand-border bg-surface-selected text-surface-selected-foreground"
                                  : "border-transparent hover:bg-surface-hover",
                                !hasCoords && "cursor-default opacity-65"
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-subtle font-mono text-[10px] font-bold text-brand-subtle-foreground">
                                  {idx + 1}
                                </span>
                                <span className="truncate font-medium text-foreground">
                                  {stop.name}
                                </span>
                              </div>
                              <Badge
                                variant={hasCoords ? "secondary" : "warning"}
                                className="shrink-0 text-[10px]"
                              >
                                {hasCoords ? stop.role : "No GPS"}
                              </Badge>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </DetailSection>
          )}
        </>
      )}
    </DetailWorkspacePanel>
  );
}
