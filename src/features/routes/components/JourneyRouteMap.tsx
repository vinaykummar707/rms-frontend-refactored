import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LngLat } from "maplibre-gl";
import { Layer, Marker, NavigationControl, Source, type MapRef } from "react-map-gl/maplibre";
import { BusFront, CircleAlert, LocateFixed, Maximize2, Move, Pencil } from "lucide-react";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { roadRoutingConfigured } from "@/features/routes/services/roadRoutingService";
import { isValidCoordinates, type Coordinates } from "@/features/stops/utils/coordinates";
import { cn } from "cn";
import { buildJourneyGeometry, getLegGuidePosition, measureJourneyLeg, positionAlongJourneyLeg } from "../utils/journeyGeometry";
import { getJourneyLegKeys, type JourneyPathEdits } from "../utils/journeyPathEdits";
import { useJourneyRoadRoute } from "../utils/useJourneyRoadRoute";
import type { JourneyStop } from "../utils/journeyStops";

export interface JourneyRouteMapProps {
  stops: readonly JourneyStop[];
  isReturn: boolean;
  timeline: ReactNode;
  expanded?: boolean;
  pathScope?: string;
  pathEdits?: JourneyPathEdits;
  onPathEdit?: (legKey: string, point: Coordinates | null) => void;
  liveBus?: {
    currentStopIndex: number;
    segmentProgress: number;
  };
}

const NO_PATH_EDITS: JourneyPathEdits = {};
const ROUTE_LAYER_ID = "journey-road-legs";
const ROUTE_LAYERS = [ROUTE_LAYER_ID];
const distanceFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const formatDistance = (meters: number) => `${distanceFormat.format(meters / 1000)} km`;

function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme", "class"] });
  return () => observer.disconnect();
}

const getRouteColor = () => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim();

function RouteGuideMarker({ position, label, onDrop }: {
  position: LngLat;
  label: string;
  onDrop: (position: LngLat) => void;
}) {
  const [dragPosition, setDragPosition] = useState<LngLat | null>(null);
  const current = dragPosition ?? position;
  return (
    <Marker
      longitude={current.lng}
      latitude={current.lat}
      draggable
      style={{ zIndex: 1 }}
      onDrag={(event) => setDragPosition(event.lngLat)}
      onDragEnd={(event) => {
        setDragPosition(null);
        onDrop(event.lngLat);
      }}
      onClick={(event) => event.originalEvent.stopPropagation()}
    >
      <div
        role="img"
        aria-label={`Drag route point for ${label}`}
        title="Drag to a different road"
        className="grid size-8 cursor-move touch-none place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-md"
      >
        <Move aria-hidden="true" className="size-4" />
      </div>
    </Marker>
  );
}

export function JourneyRouteMap({
  stops,
  isReturn,
  timeline,
  expanded = false,
  pathScope = "",
  pathEdits = NO_PATH_EDITS,
  onPathEdit,
  liveBus,
}: JourneyRouteMapProps) {
  const mapRef = useRef<MapRef>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [tileError, setTileError] = useState(false);
  const [focusedStop, setFocusedStop] = useState<LngLat | null>(null);
  const [editing, setEditing] = useState(false);
  const [followBus, setFollowBus] = useState(true);
  const [selectedLeg, setSelectedLeg] = useState<{ key: string; anchor?: LngLat } | null>(null);
  const routeColor = useSyncExternalStore(subscribeToTheme, getRouteColor);
  const geometry = useMemo(() => buildJourneyGeometry(stops), [stops]);
  const { points, mappedCount, sections, complete } = geometry;
  const legKeys = useMemo(() => getJourneyLegKeys(stops, isReturn, pathScope), [stops, isReturn, pathScope]);
  const guidePoints = useMemo(() => {
    const points = new Map<number, Coordinates>();
    legKeys.forEach((key, index) => {
      const guide = key ? pathEdits[key] : undefined;
      if (guide) points.set(index, guide);
    });
    return points;
  }, [legKeys, pathEdits]);
  const { bounds, legs, legLines, line, totalMeters, isRouting, error, retry } =
    useJourneyRoadRoute(geometry, status === "ready", guidePoints);
  const busStopIndex = liveBus?.currentStopIndex ?? -1;
  const busProgress = liveBus?.segmentProgress ?? 0;
  const busLeg = legLines[busStopIndex + 1];
  const measuredBusLeg = useMemo(
    () => busStopIndex >= 0 && busLeg?.length ? measureJourneyLeg(busLeg) : null,
    [busLeg, busStopIndex],
  );
  const busPosition = useMemo(
    () => busProgress > 0
      ? measuredBusLeg && positionAlongJourneyLeg(measuredBusLeg, busProgress)
      : points[busStopIndex] ?? null,
    [busProgress, busStopIndex, measuredBusLeg, points],
  );
  const activeIndex = editing && selectedLeg ? legKeys.indexOf(selectedLeg.key) : -1;
  const activeKey = legKeys[activeIndex];
  const activeGuide = guidePoints.get(activeIndex);
  const activeLabel = activeKey ? `${stops[activeIndex - 1].name} to ${stops[activeIndex].name}` : "";

  function legPosition(index: number): LngLat {
    const guide = guidePoints.get(index);
    return guide
      ? new LngLat(guide.longitude, guide.latitude)
      : getLegGuidePosition(legLines[index], points[index - 1]!, points[index]!);
  }

  function selectLeg(index: number, anchor?: LngLat) {
    const key = legKeys[index];
    if (!key) return;
    setSelectedLeg({ key, anchor });
    if (!anchor) mapRef.current?.easeTo({ center: legPosition(index), duration: 250 });
  }

  function updatePathPoint(point: LngLat) {
    if (!activeKey || !onPathEdit) return;
    const { lat, lng } = point.wrap();
    const coordinates = { latitude: Number(lat.toFixed(7)), longitude: Number(lng.toFixed(7)) };
    if (isValidCoordinates(coordinates)) onPathEdit(activeKey, coordinates);
  }

  useEffect(() => {
    if (status !== "loading") return;
    const timer = window.setTimeout(() => setStatus("failed"), 12000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const fitRoute = useCallback(() => {
    if (!bounds.isEmpty()) mapRef.current?.fitBounds(bounds, { padding: 42, maxZoom: 16, duration: 0 });
  }, [bounds]);

  useEffect(() => {
    if (status !== "ready") return;
    mapRef.current?.resize();
    if (!editing) fitRoute();
  }, [editing, expanded, fitRoute, status]);

  useEffect(() => {
    if (status === "ready" && followBus && busPosition && (busStopIndex > 0 || busProgress > 0)) {
      mapRef.current?.easeTo({ center: busPosition, duration: 180 });
    }
  }, [busPosition, busProgress, busStopIndex, followBus, status]);

  function focusStop(index: number) {
    const point = points[index];
    const map = mapRef.current;
    if (!map || !point) return;
    setFocusedStop(point);
    map.easeTo({ center: point, zoom: Math.max(15, map.getZoom()), duration: 400 });
  }

  const firstPoint = points.find((point) => point !== null);
  if (!firstPoint) return timeline;

  if (status === "failed") {
    return (
      <>
        <Alert role="status">
          <CircleAlert />
          <AlertDescription>
            The route map could not load.
            <Button type="button" size="sm" variant="secondary" onClick={() => setStatus("loading")}>
              Retry map
            </Button>
          </AlertDescription>
        </Alert>
        {timeline}
      </>
    );
  }

  const direction = isReturn ? "Down Route" : "Up Route";
  return (
    <div className={cn(
      "min-w-0 gap-3",
      liveBus ? "flex h-full min-h-0 flex-col overflow-y-auto p-3" : expanded
        ? "grid md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,1fr)_minmax(12rem,25%)] md:grid-rows-1"
        : "flex flex-col",
    )}>
      <div className={cn("flex min-h-0 min-w-0 flex-col gap-3", liveBus && "flex-1")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">Total driving distance</p>
            <p aria-live="polite" className="text-base font-semibold tabular-nums">
              {isRouting ? "Calculating…" : totalMeters === null ? "Unavailable" : formatDistance(totalMeters)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onPathEdit && (editing || (roadRoutingConfigured && sections.length > 0)) && (
              <Button
                type="button"
                size="sm"
                variant={editing ? "default" : "secondary"}
                aria-pressed={editing}
                disabled={status !== "ready"}
                onClick={() => {
                  if (!editing && (!selectedLeg || !legKeys.includes(selectedLeg.key))) {
                    selectLeg(legKeys.findIndex(Boolean));
                  }
                  setEditing(!editing);
                }}
              >
                <Pencil data-icon="inline-start" /> {editing ? "Done editing" : "Edit route path"}
              </Button>
            )}
            {liveBus && (
              <Button
                type="button"
                size="sm"
                variant={followBus ? "soft" : "secondary"}
                aria-pressed={followBus}
                disabled={status !== "ready"}
                onClick={() => {
                  if (!followBus && busPosition) mapRef.current?.easeTo({ center: busPosition, duration: 180 });
                  setFollowBus(!followBus);
                }}
              >
                <LocateFixed data-icon="inline-start" /> Follow simulated bus
              </Button>
            )}
            <Button type="button" size="sm" variant="secondary" disabled={status !== "ready"} onClick={() => {
              if (liveBus) setFollowBus(false);
              setFocusedStop(null);
              fitRoute();
            }}>
              <Maximize2 data-icon="inline-start" /> Fit route
            </Button>
          </div>
        </div>

        {editing && onPathEdit && (
          <div className="flex flex-col gap-2 rounded-lg border bg-surface-tinted p-2 text-xs">
            <p>Select a leg on the map or in the stop list, then drag its route point to the road you want.</p>
            <p className="text-muted-foreground">Path edits last for this editor session.</p>
            {activeKey && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{activeLabel}</span>
                <Button type="button" size="xs" variant="secondary" onClick={() => {
                  const center = mapRef.current?.getCenter();
                  if (center) updatePathPoint(center);
                }}>
                  <LocateFixed data-icon="inline-start" /> Use map center
                </Button>
                {activeGuide && (
                  <Button type="button" size="xs" variant="secondary" onClick={() => {
                    onPathEdit(activeKey, null);
                    setSelectedLeg({ key: activeKey });
                  }}>
                    Reset leg
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        <div
          role="region"
          aria-label="Journey route map"
          className={cn(
            "relative isolate shrink-0 overflow-hidden rounded-lg border bg-surface-sunken",
            liveBus ? "min-h-48 flex-1" : expanded
              ? "h-[clamp(22rem,60dvh,38rem)] md:h-auto md:min-h-72 md:flex-1"
              : "h-[clamp(20rem,48dvh,34rem)]",
          )}
        >
          <OpenFreeMap
            ref={mapRef}
            initialViewState={{ latitude: firstPoint.lat, longitude: firstPoint.lng, zoom: 15 }}
            style={{ width: "100%", height: "100%" }}
            dragRotate={false}
            touchPitch={false}
            cooperativeGestures
            interactiveLayerIds={editing && routeColor && line.features.length > 0 ? ROUTE_LAYERS : undefined}
            onClick={(event) => {
              if (!editing) return;
              const index: unknown = event.features?.[0]?.properties.legIndex;
              if (typeof index === "number") selectLeg(index, event.lngLat);
            }}
            onLoad={() => {
              setTileError(false);
              setStatus("ready");
            }}
            onError={() => {
              if (status === "ready") setTileError(true);
              else setStatus("failed");
            }}
          >
            <NavigationControl position="top-right" showCompass={false} />
            {routeColor && line.features.length > 0 && (
              <Source
                type="geojson"
                data={line}
                attribution='<a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">© Geoapify</a>'
              >
                <Layer
                  id={ROUTE_LAYER_ID}
                  type="line"
                  layout={{ "line-cap": "round", "line-join": "round" }}
                  paint={{
                    "line-color": routeColor,
                    "line-width": ["case", ["==", ["get", "legIndex"], activeIndex], 7, 4],
                  }}
                />
              </Source>
            )}
            {points.map((point, index) => point && (
              <Marker key={index} latitude={point.lat} longitude={point.lng}>
                <Button
                  type="button"
                  size="icon-xs"
                  variant={focusedStop === point || stops[index].role !== "Via" ? "default" : "secondary"}
                  className="relative rounded-full border-background font-semibold tabular-nums shadow-sm"
                  aria-label={`${index + 1}. ${stops[index].name}, ${stops[index].role}`}
                  onClick={() => focusStop(index)}
                >
                  {index + 1}
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-full left-1/2 mb-1 max-w-36 -translate-x-1/2 truncate rounded border bg-card px-1.5 py-0.5 text-[11px] text-card-foreground shadow-sm">
                    {stops[index].name}
                  </span>
                </Button>
              </Marker>
            ))}
            {busPosition && (
              <Marker longitude={busPosition.lng} latitude={busPosition.lat} anchor="bottom" offset={[0, -14]}>
                <div
                  role="img"
                  aria-label="Simulated bus location"
                  className="grid size-8 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-md"
                >
                  <BusFront aria-hidden="true" className="size-4" />
                </div>
              </Marker>
            )}
            {activeKey && (
              <RouteGuideMarker
                key={activeKey}
                position={activeGuide || !selectedLeg?.anchor ? legPosition(activeIndex) : selectedLeg.anchor}
                label={activeLabel}
                onDrop={updatePathPoint}
              />
            )}
          </OpenFreeMap>
          {status === "loading" && (
            <div role="status" className="absolute inset-0 grid place-items-center">
              <Skeleton className="absolute inset-0 rounded-none" />
              <span className="relative text-sm text-muted-foreground">Loading route map…</span>
            </div>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {direction} · {mappedCount} of {stops.length} stops mapped.
          {!complete && " The full route requires coordinates for the source, destination, and every via stop."}
          {sections.length > 0 && !roadRoutingConfigured && " Set a Geoapify API key to calculate driving distances."}
          {liveBus && !isRouting && !busPosition && " Simulated bus location is unavailable for the current leg."}
        </p>
        {error && (
          <Alert role="status">
            <CircleAlert />
            <AlertDescription className="flex flex-wrap items-center gap-2">
              {error.message}
              <Button type="button" size="sm" variant="secondary" onClick={retry}>Retry routing</Button>
            </AlertDescription>
          </Alert>
        )}
        {tileError && <p role="status" className="text-xs text-muted-foreground">Some map tiles could not load.</p>}
      </div>

      {!liveBus && <div className={cn("min-w-0 flex flex-col gap-2", expanded && "min-h-0")}>
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Journey timeline
          </h3>
          <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
            {stops.length} {stops.length === 1 ? "stop" : "stops"}
          </Badge>
        </div>
        <ol
          aria-label="Stops in journey order"
          className={cn(
            "overflow-y-auto rounded-xl border border-border/70 bg-surface-sunken/50 p-2.5",
            expanded ? "max-h-72 md:max-h-none md:flex-1" : "max-h-56",
          )}
        >
          {stops.map((stop, index) => {
            const leg = legs[index];
            const isFocused = Boolean(focusedStop && points[index] && focusedStop === points[index]);
            const isLegActive = Boolean(editing && legKeys[index] && activeIndex === index);
            const roleVariant =
              stop.role === "Source"
                ? "success"
                : stop.role === "Destination"
                  ? "destructive"
                  : "secondary";

            return (
              <li key={index} className="flex min-w-0 items-stretch gap-2.5 text-xs">
                <div className="flex w-6 shrink-0 flex-col items-center">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "w-0.5 flex-1",
                      index > 0 ? "bg-border" : "bg-transparent",
                    )}
                  />
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition-shadow",
                      stop.role === "Source"
                        ? "bg-success text-success-foreground shadow-2xs ring-2 ring-success/20"
                        : stop.role === "Destination"
                          ? "bg-destructive text-destructive-foreground shadow-2xs ring-2 ring-destructive/20"
                          : "border border-brand-border bg-brand-subtle text-brand-subtle-foreground",
                      isFocused && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                    )}
                  >
                    {index + 1}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "w-0.5 flex-1",
                      index < stops.length - 1 ? "bg-border" : "bg-transparent",
                    )}
                  />
                </div>

                <div
                  className={cn(
                    "my-1 flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-3 py-2 shadow-2xs transition-colors",
                    isFocused || isLegActive
                      ? "border-brand-border bg-surface-selected/55"
                      : "border-border/80 bg-card hover:border-brand-border/60 hover:bg-surface-hover/50",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    {stop.coordinates ? (
                      <button
                        type="button"
                        className="block max-w-full truncate rounded-xs text-left text-xs font-semibold text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60"
                        disabled={status !== "ready"}
                        onClick={() => focusStop(index)}
                      >
                        {stop.name}
                      </button>
                    ) : (
                      <p className="truncate font-semibold text-foreground">{stop.name}</p>
                    )}

                    <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Badge
                          variant={roleVariant}
                          className="h-4 px-1.5 text-[10px] font-semibold uppercase tracking-wide"
                        >
                          {stop.role}
                        </Badge>
                        {!stop.coordinates && (
                          <span className="text-[11px] text-muted-foreground">
                            No coords
                          </span>
                        )}
                      </div>

                      {index > 0 && (
                        <span
                          className={cn(
                            "inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums",
                            leg !== null
                              ? "border-border/70 bg-surface-sunken text-foreground/85"
                              : "border-transparent text-muted-foreground",
                          )}
                          title={
                            leg === null
                              ? "Driving distance unavailable"
                              : "Driving distance from the previous stop"
                          }
                        >
                          {leg === null ? "—" : formatDistance(leg)}
                        </span>
                      )}
                    </div>
                  </div>

                  {editing && legKeys[index] && (
                    <Button
                      type="button"
                      variant={activeIndex === index ? "default" : "secondary"}
                      size="icon-xs"
                      className="shrink-0"
                      aria-label={`Edit leg ${stops[index - 1].name} to ${stop.name}`}
                      aria-pressed={activeIndex === index}
                      onClick={() => selectLeg(index)}
                    >
                      <Pencil />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>}
    </div>
  );
}
