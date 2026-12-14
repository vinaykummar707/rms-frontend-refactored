import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { LngLat } from "maplibre-gl";
import { Layer, Marker, NavigationControl, Source, type MapRef } from "react-map-gl/maplibre";
import { BusFront, CircleAlert, LocateFixed, Maximize2, Move, Navigation, Pencil } from "lucide-react";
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
import { computeNavigationSnapshot, smoothBearingDegrees } from "../utils/turnByTurnNavigation";
import type { JourneyAnnouncementMarkerGroup } from "../utils/announcementMapMarkers";
import { useJourneyRoadRoute } from "../utils/useJourneyRoadRoute";
import { usePreviewNavigationSimulation } from "../utils/usePreviewNavigationSimulation";
import type { JourneyStop } from "../utils/journeyStops";
import { AnnouncementMarkerButton, AnnouncementMarkerCard } from "./AnnouncementMarkerOverlay";
import { ManeuverIcon, NavigationHud } from "./NavigationHud";

export interface ExternalMapNavigationControls {
  navEnabled: boolean;
  showTurnHud: boolean;
  is3D: boolean;
  followBus: boolean;
  onFollowBusChange: (follow: boolean) => void;
  voiceEnabled: boolean;
  fitRequestKey: number;
  zoomRequest?: { delta: number };
}

export interface JourneyRouteMapProps {
  stops: readonly JourneyStop[];
  isReturn: boolean;
  timeline: ReactNode;
  expanded?: boolean;
  pathScope?: string;
  pathEdits?: JourneyPathEdits;
  onPathEdit?: (legKey: string, point: Coordinates | null) => void;
  onRoadLegsResolved?: (legMeters: Array<number | null>) => void;
  resolvedRoadRoute?: ReturnType<typeof useJourneyRoadRoute>;
  headless?: boolean;
  navigationControls?: ExternalMapNavigationControls;
  announcementMarkers?: JourneyAnnouncementMarkerGroup[];
  showAnnouncementMarkers?: boolean;
  bottomLeftOverlay?: ReactNode;
  liveBus?: {
    currentStopIndex: number;
    segmentProgress: number;
    speedKmh?: number;
    isPlaying?: boolean;
    isFinished?: boolean;
    suppressVoice?: boolean;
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
  onRoadLegsResolved,
  resolvedRoadRoute,
  headless = false,
  navigationControls,
  announcementMarkers,
  showAnnouncementMarkers = true,
  bottomLeftOverlay,
  liveBus,
}: JourneyRouteMapProps) {
  const mapRef = useRef<MapRef>(null);
  const smoothedBearingRef = useRef<number | null>(null);
  const justEnteredNavRef = useRef(false);
  const lastCamTickRef = useRef<number | null>(null);
  const entryEaseUntilRef = useRef(0);
  const prevNavEnabledRef = useRef<boolean>(false);
  const prevFollowBusRef = useRef<boolean>(true);
  const lastFitKeyRef = useRef<number>(navigationControls?.fitRequestKey ?? 0);
  const lastZoomRequestRef = useRef(navigationControls?.zoomRequest);
  const spokenKeysRef = useRef<Set<string>>(new Set());
  const activeVoiceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [tileError, setTileError] = useState(false);
  const [focusedStop, setFocusedStop] = useState<LngLat | null>(null);
  const [editing, setEditing] = useState(false);
  const [localFollowBus, setLocalFollowBus] = useState(true);
  const [localNavMode, setLocalNavMode] = useState(() => Boolean(liveBus));
  const [localIs3D, setLocalIs3D] = useState(true);
  const [localVoiceEnabled, setLocalVoiceEnabled] = useState(false);
  const [selectedLeg, setSelectedLeg] = useState<{ key: string; anchor?: LngLat } | null>(null);
  const [selectedAnnouncementKey, setSelectedAnnouncementKey] = useState<string | null>(null);

  const navMode = navigationControls ? navigationControls.navEnabled : localNavMode;
  const showTurnHud = navigationControls ? navigationControls.showTurnHud : true;
  const is3D = navigationControls ? navigationControls.is3D : localIs3D;
  const prevIs3DRef = useRef<boolean>(is3D);
  const followBus = navigationControls ? navigationControls.followBus : localFollowBus;
  const voiceEnabled = navigationControls ? navigationControls.voiceEnabled : localVoiceEnabled;
  const setFollowBus = useCallback(
    (next: boolean) => {
      if (navigationControls) navigationControls.onFollowBusChange(next);
      else setLocalFollowBus(next);
    },
    [navigationControls],
  );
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
  const localRoadRoute = useJourneyRoadRoute(geometry, status === "ready" && !resolvedRoadRoute, guidePoints);
  const { bounds, legs, legSeconds, legSteps, legLines, line, totalMeters, isRouting, error, retry } =
    resolvedRoadRoute ?? localRoadRoute;

  useEffect(() => {
    onRoadLegsResolved?.(legs);
  }, [legs, onRoadLegsResolved]);

  const hasNavigableRoute = mappedCount >= 2 && stops.length >= 2;
  const previewSim = usePreviewNavigationSimulation({
    enabled: !liveBus && navMode && hasNavigableRoute,
    stops,
    legs,
    legLines,
  });

  const activeNavState = useMemo(
    () => liveBus ?? (navMode ? {
      currentStopIndex: previewSim.currentStopIndex,
      segmentProgress: previewSim.segmentProgress,
      speedKmh: previewSim.speedKmh,
      isPlaying: previewSim.isPlaying,
      isFinished: previewSim.isFinished,
      suppressVoice: false,
    } : null),
    [
      liveBus,
      navMode,
      previewSim.currentStopIndex,
      previewSim.isFinished,
      previewSim.isPlaying,
      previewSim.segmentProgress,
      previewSim.speedKmh,
    ],
  );

  const navSnapshot = useMemo(
    () => (navMode && activeNavState && hasNavigableRoute
      ? computeNavigationSnapshot({
        stops,
        legLines,
        legMeters: legs,
        legSeconds,
        legSteps,
        currentStopIndex: activeNavState.currentStopIndex,
        segmentProgress: activeNavState.segmentProgress,
        speedKmh: activeNavState.speedKmh ?? 0,
        isFinished: activeNavState.isFinished,
      })
      : null),
    [activeNavState, hasNavigableRoute, legLines, legSeconds, legSteps, legs, navMode, stops],
  );

  const traveledGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: navSnapshot?.traveledCoordinates.length
      ? [{
        type: "Feature" as const,
        properties: {},
        geometry: { type: "MultiLineString" as const, coordinates: navSnapshot.traveledCoordinates },
      }]
      : [],
  }), [navSnapshot]);

  const remainingGeoJson = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: navSnapshot?.remainingCoordinates.length
      ? [{
        type: "Feature" as const,
        properties: {},
        geometry: { type: "MultiLineString" as const, coordinates: navSnapshot.remainingCoordinates },
      }]
      : [],
  }), [navSnapshot]);

  const busStopIndex = activeNavState?.currentStopIndex ?? -1;
  const busProgress = activeNavState?.segmentProgress ?? 0;
  const busLeg = legLines[busStopIndex + 1];
  const measuredBusLeg = useMemo(
    () => busStopIndex >= 0 && busLeg?.length ? measureJourneyLeg(busLeg) : null,
    [busLeg, busStopIndex],
  );
  const busPosition = useMemo(
    () => navSnapshot?.busPosition ?? (
      busProgress > 0
        ? measuredBusLeg && positionAlongJourneyLeg(measuredBusLeg, busProgress)
        : points[busStopIndex] ?? null
    ),
    [busProgress, busStopIndex, measuredBusLeg, navSnapshot?.busPosition, points],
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

  const fitRoute = useCallback((animate = false) => {
    if (!bounds.isEmpty()) {
      mapRef.current?.fitBounds(bounds, {
        padding: 42,
        maxZoom: 16,
        bearing: 0,
        pitch: 0,
        duration: animate ? 400 : 0,
      });
    }
  }, [bounds]);

  function enterNavigationMode() {
    setEditing(false);
    setFocusedStop(null);
    smoothedBearingRef.current = null;
    justEnteredNavRef.current = true;
    setFollowBus(true);
    setLocalNavMode(true);
    if (!liveBus) previewSim.play();
  }

  function exitNavigationMode() {
    setLocalNavMode(false);
    smoothedBearingRef.current = null;
    justEnteredNavRef.current = false;
    if (!liveBus) previewSim.pause();
    fitRoute(true);
  }

  useEffect(() => {
    if (status !== "ready") return;
    mapRef.current?.resize();
    if (!editing && !navMode) fitRoute();
  }, [editing, expanded, fitRoute, navMode, status]);

  useEffect(() => {
    const key = navigationControls?.fitRequestKey ?? 0;
    if (status !== "ready" || key === lastFitKeyRef.current) return;
    lastFitKeyRef.current = key;
    fitRoute(true);
  }, [fitRoute, navigationControls?.fitRequestKey, status]);

  const zoomRequest = navigationControls?.zoomRequest;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== "ready" || !zoomRequest || lastZoomRequestRef.current === zoomRequest) return;
    lastZoomRequestRef.current = zoomRequest;
    map.easeTo({ zoom: map.getZoom() + zoomRequest.delta, duration: 200 });
  }, [status, zoomRequest]);

  useEffect(() => {
    if (prevIs3DRef.current === is3D) return;
    prevIs3DRef.current = is3D;
    if (!navigationControls || status !== "ready") return;
    if (!navMode || !followBus) {
      mapRef.current?.easeTo({ pitch: is3D ? 50 : 0, duration: 300 });
    }
  }, [followBus, is3D, navMode, navigationControls, status]);

  const selectedAnnouncementGroup = showAnnouncementMarkers
    ? announcementMarkers?.find((group) => group.key === selectedAnnouncementKey) ?? null
    : null;

  useEffect(() => {
    if (!selectedAnnouncementGroup) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedAnnouncementKey(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedAnnouncementGroup]);

  useEffect(() => {
    const isMoving = Boolean(activeNavState?.isPlaying) && !activeNavState?.isFinished;
    const suppressVoice = Boolean(activeNavState?.suppressVoice);
    const voiceCue = navSnapshot?.voiceCue;
    if ((!voiceEnabled || suppressVoice) && activeVoiceRef.current && "speechSynthesis" in window) {
      activeVoiceRef.current = null;
      window.speechSynthesis.cancel();
    }
    if (!voiceEnabled) {
      spokenKeysRef.current.clear();
      return;
    }
    if (suppressVoice || !isMoving || !voiceCue || !navMode) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (spokenKeysRef.current.has(voiceCue.key)) return;

    spokenKeysRef.current.add(voiceCue.key);
    if (activeVoiceRef.current) window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(voiceCue.text);
    utterance.rate = 1.02;
    activeVoiceRef.current = utterance;
    const clear = () => {
      if (activeVoiceRef.current === utterance) activeVoiceRef.current = null;
    };
    utterance.onend = clear;
    utterance.onerror = clear;
    window.speechSynthesis.speak(utterance);
  }, [
    activeNavState?.isFinished,
    activeNavState?.isPlaying,
    activeNavState?.suppressVoice,
    navMode,
    navSnapshot?.voiceCue,
    voiceEnabled,
  ]);

  useEffect(() => {
    return () => {
      if (activeVoiceRef.current && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (status !== "ready") return;
    if (prevNavEnabledRef.current && !navMode) {
      smoothedBearingRef.current = null;
      justEnteredNavRef.current = false;
      fitRoute(true);
    } else if (!prevNavEnabledRef.current && navMode) {
      smoothedBearingRef.current = null;
      justEnteredNavRef.current = true;
    }
    if (!prevFollowBusRef.current && followBus) {
      justEnteredNavRef.current = true;
    }
    prevNavEnabledRef.current = navMode;
    prevFollowBusRef.current = followBus;
  }, [fitRoute, followBus, navMode, status]);

  useEffect(() => {
    if (status !== "ready" || !followBus) {
      lastCamTickRef.current = null;
      entryEaseUntilRef.current = 0;
      return;
    }
    const map = mapRef.current;
    if (!map) return;

    const now = performance.now();
    const dtSec = lastCamTickRef.current === null
      ? 1 / 60
      : Math.min(0.1, Math.max(0.001, (now - lastCamTickRef.current) / 1000));
    lastCamTickRef.current = now;

    if (navMode && navSnapshot) {
      const alpha = 1 - Math.exp(-dtSec * 6);
      const nextBearing = smoothedBearingRef.current === null
        ? navSnapshot.bearing
        : smoothBearingDegrees(smoothedBearingRef.current, navSnapshot.bearing, alpha);
      smoothedBearingRef.current = nextBearing;
      const enteredNow = justEnteredNavRef.current;
      justEnteredNavRef.current = false;
      const cameraTarget = {
        center: navSnapshot.busPosition,
        bearing: nextBearing,
        pitch: is3D ? 55 : 0,
        zoom: Math.max(16.8, map.getZoom()),
      };
      if (enteredNow) {
        entryEaseUntilRef.current = now + 550;
        map.easeTo({ ...cameraTarget, duration: 550 });
      } else if (now >= entryEaseUntilRef.current) {
        map.jumpTo(cameraTarget);
      }
      return;
    }

    if (busPosition && (busStopIndex > 0 || busProgress > 0)) {
      const enteredNow = justEnteredNavRef.current;
      justEnteredNavRef.current = false;
      if (enteredNow) {
        entryEaseUntilRef.current = now + 300;
        map.easeTo({ center: busPosition, bearing: 0, pitch: 0, duration: 300 });
      } else if (now >= entryEaseUntilRef.current) {
        map.jumpTo({ center: busPosition, bearing: 0, pitch: 0 });
      }
    }
  }, [busPosition, busProgress, busStopIndex, followBus, is3D, navMode, navSnapshot, status]);

  function focusStop(index: number) {
    const point = points[index];
    const map = mapRef.current;
    if (!map || !point) return;
    if (navMode) setFollowBus(false);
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
  const mapRegion = (
    <div
      role="region"
      aria-label="Journey route map"
      className={cn(
        "relative isolate overflow-hidden bg-surface-sunken",
        headless
          ? "h-full w-full min-h-0"
          : cn(
            "shrink-0 rounded-lg border",
            liveBus ? "min-h-48 flex-1" : expanded
              ? "h-[clamp(22rem,60dvh,38rem)] md:h-auto md:min-h-72 md:flex-1"
              : "h-[clamp(20rem,48dvh,34rem)]",
          ),
      )}
    >
      <OpenFreeMap
        ref={mapRef}
        initialViewState={{ latitude: firstPoint.lat, longitude: firstPoint.lng, zoom: 15 }}
        style={{ width: "100%", height: "100%" }}
        dragRotate={navMode || (Boolean(navigationControls) && is3D)}
        touchPitch={navMode || (Boolean(navigationControls) && is3D)}
        cooperativeGestures={!navMode && !headless}
        interactiveLayerIds={editing && routeColor && line.features.length > 0 ? ROUTE_LAYERS : undefined}
        onDragStart={() => {
          if (navMode) setFollowBus(false);
        }}
        onClick={(event) => {
          setSelectedAnnouncementKey(null);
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
        {!headless && <NavigationControl position="top-right" showCompass={navMode} />}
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
                "line-opacity": navMode && navSnapshot ? 0.3 : 1,
                "line-width": ["case", ["==", ["get", "legIndex"], activeIndex], 7, 4],
              }}
            />
          </Source>
        )}
        {navMode && navSnapshot && routeColor && traveledGeoJson.features.length > 0 && (
          <Source type="geojson" data={traveledGeoJson}>
            <Layer
              id="journey-nav-traveled"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{
                "line-color": routeColor,
                "line-opacity": 0.35,
                "line-width": 6,
              }}
            />
          </Source>
        )}
        {navMode && navSnapshot && routeColor && remainingGeoJson.features.length > 0 && (
          <Source type="geojson" data={remainingGeoJson}>
            <Layer
              id="journey-nav-remaining-casing"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{
                "line-color": routeColor,
                "line-opacity": 0.25,
                "line-width": 11,
              }}
            />
            <Layer
              id="journey-nav-remaining"
              type="line"
              layout={{ "line-cap": "round", "line-join": "round" }}
              paint={{
                "line-color": routeColor,
                "line-width": 6.5,
              }}
            />
          </Source>
        )}
        {points.map((point, index) => point && (
          <Marker key={index} latitude={point.lat} longitude={point.lng} style={{ zIndex: 2 }}>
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
        {showAnnouncementMarkers && announcementMarkers?.map((group) => {
          const isSelected = selectedAnnouncementGroup?.key === group.key;
          const isPlaying = group.items.some((item) => item.status === "playing");
          return (
            <Marker
              key={group.key}
              longitude={group.lng}
              latitude={group.lat}
              anchor={group.atStopPin ? "top" : "center"}
              offset={group.atStopPin ? [0, 14] : undefined}
              style={{ zIndex: isSelected ? 20 : isPlaying ? 10 : 1 }}
            >
              <AnnouncementMarkerButton
                group={group}
                selected={isSelected}
                onSelect={() => setSelectedAnnouncementKey((prev) => (prev === group.key ? null : group.key))}
              />
            </Marker>
          );
        })}
        {navMode && navSnapshot && navSnapshot.primaryManeuver.maneuverKind !== "depart" && (
          <Marker
            longitude={navSnapshot.primaryManeuver.coordinate[0]}
            latitude={navSnapshot.primaryManeuver.coordinate[1]}
            anchor="center"
          >
            <div
              role="img"
              aria-label={navSnapshot.primaryManeuver.instructionText}
              className="grid size-6 place-items-center rounded-full border-2 border-background bg-brand-emphasis text-brand-emphasis-foreground shadow-md"
            >
              <ManeuverIcon kind={navSnapshot.primaryManeuver.maneuverKind} className="size-3.5" />
            </div>
          </Marker>
        )}
        {busPosition && (
          navMode && navSnapshot ? (
            <Marker
              longitude={busPosition.lng}
              latitude={busPosition.lat}
              anchor="center"
              rotation={navSnapshot.bearing}
              rotationAlignment="map"
              pitchAlignment="map"
            >
              <div
                role="img"
                aria-label="Simulated bus heading"
                className="relative grid size-9 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/25"
              >
                <Navigation aria-hidden="true" className="size-4 -rotate-45 fill-current" />
              </div>
            </Marker>
          ) : (
            <Marker longitude={busPosition.lng} latitude={busPosition.lat} anchor="bottom" offset={[0, -14]}>
              <div
                role="img"
                aria-label="Simulated bus location"
                className="grid size-8 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-md"
              >
                <BusFront aria-hidden="true" className="size-4" />
              </div>
            </Marker>
          )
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
      {navMode && navSnapshot && status === "ready" && (
        <NavigationHud
          snapshot={navSnapshot}
          is3D={is3D}
          onToggle3D={() => setLocalIs3D((prev) => !prev)}
          followBus={followBus}
          onRecenter={() => {
            justEnteredNavRef.current = true;
            setFollowBus(true);
          }}
          voiceEnabled={voiceEnabled}
          onToggleVoice={() => setLocalVoiceEnabled((prev) => !prev)}
          isFinished={Boolean(activeNavState?.isFinished)}
          previewControls={liveBus ? undefined : previewSim}
          totalStops={stops.length}
          showTurnBanner={showTurnHud}
          showBottomBar={!headless}
          showFloatingControls={!headless}
        />
      )}
      {status === "loading" && (
        <div role="status" className="absolute inset-0 grid place-items-center">
          <Skeleton className="absolute inset-0 rounded-none" />
          <span className="relative text-sm text-muted-foreground">Loading route map…</span>
        </div>
      )}
      {(selectedAnnouncementGroup || bottomLeftOverlay) && status === "ready" && (
        <div className="pointer-events-none absolute bottom-7 left-2.5 z-20 flex max-w-[calc(100%-4.5rem)] flex-col items-start gap-2">
          {selectedAnnouncementGroup && (
            <AnnouncementMarkerCard
              group={selectedAnnouncementGroup}
              onClose={() => setSelectedAnnouncementKey(null)}
            />
          )}
          {bottomLeftOverlay}
        </div>
      )}
    </div>
  );

  if (headless) {
    return mapRegion;
  }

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
            {hasNavigableRoute && (
              <Button
                type="button"
                size="sm"
                variant={navMode ? "default" : "secondary"}
                aria-pressed={navMode}
                disabled={status !== "ready"}
                onClick={() => (navMode ? exitNavigationMode() : enterNavigationMode())}
              >
                <Navigation data-icon="inline-start" />
                {liveBus
                  ? "Turn-by-turn"
                  : (navMode ? "Exit navigation" : "Preview navigation")}
              </Button>
            )}
            {onPathEdit && (editing || (roadRoutingConfigured && sections.length > 0)) && (
              <Button
                type="button"
                size="sm"
                variant={editing ? "default" : "secondary"}
                aria-pressed={editing}
                disabled={status !== "ready"}
                onClick={() => {
                  if (!editing && navMode) exitNavigationMode();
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
                  if (!followBus) {
                    justEnteredNavRef.current = true;
                    if (!navMode && busPosition) mapRef.current?.easeTo({ center: busPosition, duration: 180 });
                  }
                  setFollowBus(!followBus);
                }}
              >
                <LocateFixed data-icon="inline-start" /> Follow simulated bus
              </Button>
            )}
            <Button type="button" size="sm" variant="secondary" disabled={status !== "ready"} onClick={() => {
              if (liveBus || navMode) setFollowBus(false);
              setFocusedStop(null);
              fitRoute(true);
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

        {mapRegion}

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
