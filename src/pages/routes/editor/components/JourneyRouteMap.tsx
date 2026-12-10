import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LngLat } from "maplibre-gl";
import { Layer, Marker, NavigationControl, Source, type MapRef } from "react-map-gl/maplibre";
import { CircleAlert, LocateFixed, Maximize2, Move, Pencil } from "lucide-react";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { roadRoutingConfigured } from "@/features/routes/services/roadRoutingService";
import { isValidCoordinates, type Coordinates } from "@/features/stops/utils/coordinates";
import { cn } from "cn";
import { buildJourneyGeometry, getLegGuidePosition } from "../utils/journeyGeometry";
import { getJourneyLegKeys, type JourneyPathEdits } from "../utils/journeyPathEdits";
import { useJourneyRoadRoute } from "../utils/useJourneyRoadRoute";
import type { JourneyStop } from "../utils/journeyStops";

export interface JourneyRouteMapProps {
  stops: readonly JourneyStop[];
  isReturn: boolean;
  timeline: ReactNode;
  expanded: boolean;
  pathScope: string;
  pathEdits: JourneyPathEdits;
  onPathEdit: (legKey: string, point: Coordinates | null) => void;
}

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

export function JourneyRouteMap({ stops, isReturn, timeline, expanded, pathScope, pathEdits, onPathEdit }: JourneyRouteMapProps) {
  const mapRef = useRef<MapRef>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [tileError, setTileError] = useState(false);
  const [focusedStop, setFocusedStop] = useState<LngLat | null>(null);
  const [editing, setEditing] = useState(false);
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
    if (!activeKey) return;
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
      expanded
        ? "grid md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,1fr)_minmax(12rem,25%)] md:grid-rows-1"
        : "flex flex-col",
    )}>
      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">Total driving distance</p>
            <p aria-live="polite" className="text-base font-semibold tabular-nums">
              {isRouting ? "Calculating…" : totalMeters === null ? "Unavailable" : formatDistance(totalMeters)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(editing || (roadRoutingConfigured && sections.length > 0)) && (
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
            <Button type="button" size="sm" variant="secondary" disabled={status !== "ready"} onClick={() => {
              setFocusedStop(null);
              fitRoute();
            }}>
              <Maximize2 data-icon="inline-start" /> Fit route
            </Button>
          </div>
        </div>

        {editing && (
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
            expanded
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

      <div className={cn("min-w-0", expanded && "flex min-h-0 flex-col gap-2")}>
        {expanded && <h3 className="text-sm font-semibold">Journey timeline</h3>}
        <ol
          aria-label="Stops in journey order"
          className={cn(
            "overflow-y-auto rounded-lg border divide-y",
            expanded ? "max-h-72 md:max-h-none" : "max-h-52",
          )}
        >
          {stops.map((stop, index) => {
            const leg = legs[index];
            return (
              <li key={index} className={cn(
                "relative flex min-w-0 items-start gap-2 px-2 py-1.5 text-xs",
                expanded && index < stops.length - 1 && "after:absolute after:top-6 after:-bottom-2 after:left-[1.125rem] after:w-px after:bg-border",
              )}>
                <span className={cn(
                  "relative z-10 grid size-5 shrink-0 place-items-center rounded-full font-semibold tabular-nums",
                  stop.role === "Via" ? "bg-secondary text-secondary-foreground" : "bg-primary text-primary-foreground",
                )}>
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  {stop.coordinates ? (
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      className="h-auto max-w-full justify-start px-0 text-left"
                      disabled={status !== "ready"}
                      onClick={() => focusStop(index)}
                    >
                      <span className="truncate">{stop.name}</span>
                    </Button>
                  ) : (
                    <p className="truncate font-medium">{stop.name}</p>
                  )}
                  <p className="text-muted-foreground">{stop.coordinates ? stop.role : `${stop.role} · No coordinates`}</p>
                </div>
                {index > 0 && (
                  <span
                    className="shrink-0 text-muted-foreground tabular-nums"
                    title={leg === null ? "Driving distance unavailable" : "Driving distance from the previous stop"}
                  >
                    {leg === null ? "—" : formatDistance(leg)}
                  </span>
                )}
                {editing && legKeys[index] && (
                  <Button
                    type="button"
                    variant={activeIndex === index ? "default" : "secondary"}
                    size="icon-xs"
                    aria-label={`Edit leg ${stops[index - 1].name} to ${stop.name}`}
                    aria-pressed={activeIndex === index}
                    onClick={() => selectLeg(index)}
                  >
                    <Pencil />
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
