import { Suspense, useEffect, useId, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import { ArrowRight, ChevronDown, ChevronLeft, Download, Gauge, History, ListOrdered, Map as MapIcon, Monitor, MonitorPlay, Navigation, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useGroupRef } from "react-resizable-panels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LazyJourneyRouteMap } from "@/features/routes/components/LazyJourneyRouteMap";
import { roadRoutingConfigured } from "@/features/routes/services/roadRoutingService";
import { buildAnnouncementMarkerGroups } from "@/features/routes/utils/announcementMapMarkers";
import { buildJourneyGeometry } from "@/features/routes/utils/journeyGeometry";
import { getJourneyLegKeys } from "@/features/routes/utils/journeyPathEdits";
import { resolvePasBucketForLegMeters } from "@/features/routes/utils/pasAnnouncementDistances";
import { useJourneyRoadRoute } from "@/features/routes/utils/useJourneyRoadRoute";
import {
  buildTripPlan, groupInternalSlides, initialTripState, internalRotation, STOP_DWELL_MS, timedSlide, tripReducer, type TripState,
} from "../utils/routeSimulation";
import { prepareSimulationStops, resolveSnapshotLanguages, type RouteSimulationSnapshot } from "../utils/routeSimulationMedia";
import { SimulationBoard } from "./SimulationBoard";
import { SimulationInternal } from "./SimulationInternal";
import { SimulationMapHud } from "./SimulationMapHud";
import {
  EXTERIOR_BOARDS,
  type SimulationReadinessInfo,
  SimulationQueues,
  type SimulationTripMetrics,
} from "./SimulationQueues";

const desktopQuery = "(min-width: 64rem)";
function subscribeToDesktop(onChange: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const isDesktop = () => window.matchMedia(desktopQuery).matches;
const metersFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const meters = (value: number) => `${metersFormat.format(value)} m`;

const LOG_BADGE_VARIANT: Record<TripState["log"][number]["kind"], "info" | "brand" | "success" | "secondary" | "warning" | "outline"> = {
  Triggered: "info",
  Playing: "brand",
  Finished: "success",
  Skipped: "secondary",
  "Audio unavailable": "warning",
  "Display unavailable": "warning",
  Jumped: "outline",
};

type LogFilter = "all" | "warnings" | "skipped" | "played";

function AnnouncementLog({
  state,
  stops,
  routeNumber,
  isReturn,
  onExportQaLog,
}: {
  state: TripState;
  stops: ReturnType<typeof prepareSimulationStops>;
  routeNumber: string;
  isReturn: boolean;
  onExportQaLog: () => void;
}) {
  const [filter, setFilter] = useState<LogFilter>("all");

  const filteredLog = useMemo(() => {
    const reversed = state.log.slice(-150).reverse();
    if (filter === "all") return reversed;
    if (filter === "warnings") {
      return reversed.filter((e) => e.kind === "Audio unavailable" || e.kind === "Display unavailable");
    }
    if (filter === "skipped") return reversed.filter((e) => e.kind === "Skipped");
    return reversed.filter((e) => e.kind === "Playing" || e.kind === "Finished");
  }, [filter, state.log]);

  const warningCount = state.log.filter(
    (e) => e.kind === "Audio unavailable" || e.kind === "Display unavailable",
  ).length;
  const skippedCount = state.log.filter((e) => e.kind === "Skipped").length;

  return (
    <details className="group overflow-hidden rounded-xl border border-border/80 bg-card shadow-2xs">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 bg-card px-3 py-2.5 text-xs font-semibold text-foreground select-none transition-colors hover:bg-surface-sunken/50">
        <span className="flex items-center gap-2">
          <History aria-hidden="true" className="size-3.5 text-brand-text" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground">
            Announcement Log
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          {warningCount > 0 && (
            <Badge variant="warning" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
              {warningCount} warn
            </Badge>
          )}
          <span className="inline-flex h-4 min-w-5 items-center justify-center rounded-full bg-surface-sunken px-1.5 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
            {state.log.length}
          </span>
          <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="flex flex-col gap-2.5 border-t border-border/80 bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            value={[filter]}
            onValueChange={(vals) => {
              const next = vals[0] as LogFilter | undefined;
              if (next) setFilter(next);
            }}
            aria-label="Filter announcement log"
          >
            <ToggleGroupItem value="all" className="h-6 px-2 text-[11px]">
              All
            </ToggleGroupItem>
            <ToggleGroupItem value="played" className="h-6 px-2 text-[11px]">
              Played
            </ToggleGroupItem>
            <ToggleGroupItem value="skipped" className="h-6 px-2 text-[11px] tabular-nums">
              Skipped ({skippedCount})
            </ToggleGroupItem>
            <ToggleGroupItem value="warnings" className="h-6 px-2 text-[11px] tabular-nums">
              Warn ({warningCount})
            </ToggleGroupItem>
          </ToggleGroup>
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="h-6 border-border/80 bg-card px-2 text-[11px] text-muted-foreground hover:text-foreground"
            aria-label={`Export QA log for ${routeNumber || "route"} ${isReturn ? "return" : "outbound"}`}
            onClick={onExportQaLog}
          >
            <Download className="size-3" data-icon="inline-start" />
            QA JSON
          </Button>
        </div>

        {filteredLog.length ? (
          <ol className="flex max-h-48 flex-col divide-y divide-border/60 overflow-auto rounded-lg border border-border/75 bg-surface-sunken/35 text-xs">
            {filteredLog.map(({ kind, stop, cue, played }, index) => (
              <li key={`${state.run}-${state.log.length - index}-${kind}`} className="flex flex-col gap-0.5 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-foreground">{stops[stop]?.name ?? `Stop ${stop + 1}`}</span>
                  <Badge variant={LOG_BADGE_VARIANT[kind]} className="h-4 shrink-0 px-1.5 text-[10px]">
                    {kind}
                  </Badge>
                </div>
                {(cue || played) && (
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    {cue && <><span className="capitalize font-medium text-foreground/80">{cue.stage}</span> · Rule {meters(cue.threshold)} · Trigger {meters(cue.crossed)} into leg {cue.leg + 1}</>}
                    {played && <> · Played at {meters(played.meters)} into leg {played.leg + 1}</>}
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-lg border border-dashed border-border/80 bg-surface-sunken/40 py-3 text-center text-xs text-muted-foreground">
            {state.log.length ? "No log entries match this filter." : "Stop announcement activity will appear here during the trip."}
          </p>
        )}
      </div>
    </details>
  );
}

export default function RouteSimulation({ snapshot, onExit }: {
  snapshot: RouteSimulationSnapshot;
  onExit: () => void;
}) {
  const [state, dispatch] = useReducer(tripReducer, initialTripState);
  const [speed, setSpeed] = useState(40);
  const [scale, setScale] = useState(1);
  const [sound, setSound] = useState(snapshot.canUsePAS);
  const availableLanguages = useMemo(() => resolveSnapshotLanguages(snapshot), [snapshot]);
  const [followBus, setFollowBus] = useState(true);
  const [is3D, setIs3D] = useState(false);
  const [voice, setVoice] = useState(false);
  const [turnHud, setTurnHud] = useState(true);
  const [showAnnouncements, setShowAnnouncements] = useState(true);
  const [panels, setPanels] = useState({ map: true, boards: true, queues: true });
  const panelGroupRef = useGroupRef();
  const [fitRequestKey, setFitRequestKey] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<{ delta: number }>();
  const horizontal = useSyncExternalStore(subscribeToDesktop, isDesktop, () => false);
  const ids = useId();
  const internalGroups = useMemo(() => groupInternalSlides(snapshot.boards.internal), [snapshot.boards.internal]);
  const rotation = useMemo(() => internalRotation(internalGroups, state.internalPosition), [internalGroups, state.internalPosition]);
  const exterior = {
    front: timedSlide(snapshot.boards.front, state.elapsedMs),
    rear: timedSlide(snapshot.boards.rear, state.elapsedMs),
    side: timedSlide(snapshot.boards.side, state.elapsedMs),
    side_b: timedSlide(snapshot.boards.side_b, state.elapsedMs),
  };
  const stops = useMemo(
    () => snapshot.canUsePAS ? prepareSimulationStops(snapshot) : [],
    [snapshot],
  );
  const geometry = useMemo(() => buildJourneyGeometry(stops), [stops]);
  const guidePoints = useMemo(() => {
    const keys = getJourneyLegKeys(stops, snapshot.isReturn, snapshot.pathScope);
    return new Map(keys.flatMap((key, index) => {
      const point = key ? snapshot.pathEdits[key] : undefined;
      return point ? [[index, point] as const] : [];
    }));
  }, [snapshot, stops]);
  const road = useJourneyRoadRoute(geometry, snapshot.canUsePAS && geometry.complete, guidePoints);
  const [runRoad, setRunRoad] = useState<typeof road | null>(null);
  const activeRoad = state.mode === "trip" && runRoad ? runRoad : road;
  const plan = useMemo(
    () => buildTripPlan(activeRoad.legs.slice(1).map((leg) => leg ?? 0), snapshot.rules),
    [activeRoad.legs, snapshot.rules],
  );
  const hasRoad = geometry.complete && road.legs.length > 1 &&
    road.legs.slice(1).every((leg, index) => leg !== null && road.legLines[index + 1]?.length > 0);
  const missingLocations = stops.filter((stop) => !stop.coordinates);
  const missingAudio = stops.filter((stop) => !stop.hasStopAudio);
  const missingPrefixes = stops.length > 0
    ? availableLanguages.flatMap((lang) => {
        const missing = (["current", "next", "arriving"] as const).filter(
          (stage) => !stops[0].stages[stage].entries.find((entry) => entry.language.toLowerCase() === lang.toLowerCase())?.hasPrefix,
        );
        return missing.length ? [`${lang.toUpperCase()} (${missing.join(", ")})`] : [];
      })
    : [];
  const hasAnyPrefix = stops.length > 0 && (["current", "next", "arriving"] as const).some(
    (stage) => stops[0].stages[stage].entries.some((entry) => entry.hasPrefix),
  );
  const unrouted = !road.isRouting && roadRoutingConfigured && geometry.complete
    ? stops.flatMap((stop, index) => index > 0 && (road.legs[index] === null || !road.legLines[index]?.length)
      ? [`${stops[index - 1].name} to ${stop.name}`] : [])
    : [];
  const invalidEndpoints = !stops.length || stops[0].role !== "Source" || stops.at(-1)?.role !== "Destination";
  const queuedIds = useMemo(() => new Set(state.queue.map((cue) => cue.id)), [state.queue]);
  const announcementMarkers = useMemo(
    () => (snapshot.canUsePAS
      ? buildAnnouncementMarkerGroups({
          stops,
          plan,
          legLines: activeRoad.legLines,
          trip: {
            mode: state.mode,
            phase: state.phase,
            activeId: state.active?.cue.id,
            queuedIds,
            seenIds: state.seen,
          },
        })
      : []),
    [activeRoad.legLines, plan, queuedIds, snapshot.canUsePAS, state.active?.cue.id, state.mode, state.phase, state.seen, stops],
  );
  const playing = state.phase === "playing";
  const isTrip = state.mode === "trip" && state.phase !== "idle";

  const needsClock = playing;
  useEffect(() => {
    if (!needsClock) return;
    let previous = performance.now();
    let rafId = 0;
    const step = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - previous));
      previous = now;
      if (dt > 0) {
        dispatch({ type: "tick", ms: dt, speed, scale, plan });
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    const pauseWhenHidden = () => {
      if (playing && document.hidden) dispatch({ type: "pause" });
    };
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", pauseWhenHidden);
    };
  }, [needsClock, plan, playing, scale, speed]);

  function startTrip() {
    setRunRoad(road);
    dispatch({ type: "start", mode: "trip" });
  }

  const mapPosition = state.atStop ? 0 : Math.min(1, state.meters / (plan[state.stop]?.length || 1));
  const mapSpeed = playing && !state.atStop ? speed : 0;
  const mapFinished = state.phase === "finished" || (isTrip && state.stop >= stops.length - 1);
  const suppressVoice = Boolean(state.active) || !playing || !isTrip;
  const currentStopIndex = state.stop;
  const moving = isTrip && playing;
  const liveBus = useMemo(() => ({
    currentStopIndex,
    segmentProgress: mapPosition,
    speedKmh: mapSpeed,
    isPlaying: moving,
    isFinished: mapFinished,
    suppressVoice,
  }), [currentStopIndex, mapFinished, mapPosition, mapSpeed, moving, suppressVoice]);
  const navigationControls = useMemo(() => ({
    navEnabled: isTrip,
    followBus,
    onFollowBusChange: setFollowBus,
    is3D,
    showTurnHud: turnHud,
    voiceEnabled: voice,
    fitRequestKey,
    zoomRequest,
  }), [fitRequestKey, followBus, is3D, isTrip, turnHud, voice, zoomRequest]);
  const nextStop = stops[state.stop + 1];
  const showMap = snapshot.canUsePAS && stops.some((stop) => stop.coordinates);
  const showMapPanel = showMap && panels.map;
  const showBoardsPanel = panels.boards;
  const showQueuesPanel = panels.queues;
  const visiblePanelCount = Number(showMapPanel) + Number(showBoardsPanel) + Number(showQueuesPanel);

  function togglePanel(key: "map" | "boards" | "queues") {
    setPanels((prev) => {
      const currentlyShown = key === "map" ? showMapPanel : prev[key];
      if (currentlyShown && visiblePanelCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  }

  const mapDefaultSize = visiblePanelCount === 1 ? "100%" : showBoardsPanel && showQueuesPanel ? "46%" : showBoardsPanel ? "58%" : "66%";
  const boardsDefaultSize = visiblePanelCount === 1 ? "100%" : showMapPanel && showQueuesPanel ? "30%" : showMapPanel ? "42%" : "65%";
  const queuesDefaultSize = visiblePanelCount === 1 ? "100%" : showMapPanel && showBoardsPanel ? "24%" : showMapPanel ? "34%" : "35%";

  useEffect(() => {
    const group = panelGroupRef.current;
    if (!group) return;
    const nextLayout: Record<string, number> = {};
    if (showMap) {
      nextLayout["simulation-map"] = showMapPanel
        ? (visiblePanelCount === 1 ? 100 : showBoardsPanel && showQueuesPanel ? 46 : showBoardsPanel ? 58 : 66)
        : 0;
    }
    nextLayout["simulation-boards"] = showBoardsPanel
      ? (visiblePanelCount === 1 ? 100 : showMapPanel && showQueuesPanel ? 30 : showMapPanel ? 42 : 65)
      : 0;
    nextLayout["simulation-queues"] = showQueuesPanel
      ? (visiblePanelCount === 1 ? 100 : showMapPanel && showBoardsPanel ? 24 : showMapPanel ? 34 : 35)
      : 0;
    group.setLayout(nextLayout);
  }, [panelGroupRef, showBoardsPanel, showMap, showMapPanel, showQueuesPanel, visiblePanelCount]);
  const mapFallback = (
    <ol aria-label="Journey stops" className="flex flex-col gap-1 p-3 text-sm">
      {stops.map((stop, index) => (
        <li key={index} className={index === state.stop ? "font-semibold text-brand-text" : "text-muted-foreground"}>
          {index + 1}. {stop.name}
        </li>
      ))}
    </ol>
  );

  const totalTripMeters = useMemo(
    () => plan.reduce((sum, leg) => sum + leg.length, 0),
    [plan],
  );
  const coveredTripMeters = useMemo(() => {
    if (state.phase === "finished") return totalTripMeters;
    const completed = plan.slice(0, state.stop).reduce((sum, leg) => sum + leg.length, 0);
    return Math.min(totalTripMeters, completed + (state.atStop ? 0 : state.meters));
  }, [plan, state.atStop, state.meters, state.phase, state.stop, totalTripMeters]);
  const tripProgressPercent = totalTripMeters > 0
    ? Math.min(100, Math.round((coveredTripMeters / totalTripMeters) * 100))
    : 0;
  const remainingTripMeters = Math.max(0, totalTripMeters - coveredTripMeters);
  const tripEtaSeconds = speed > 0 && remainingTripMeters > 0
    ? remainingTripMeters / ((speed * 1000) / 3600)
    : null;
  const activeLegLength = plan[Math.min(state.stop, Math.max(0, plan.length - 1))]?.length ?? 0;
  const activeDistanceRule = useMemo(
    () => resolvePasBucketForLegMeters(snapshot.rules, activeLegLength),
    [activeLegLength, snapshot.rules],
  );
  const legLengths = useMemo(() => plan.map((leg) => leg.length), [plan]);
  const tripMetrics: SimulationTripMetrics = {
    coveredMeters: coveredTripMeters,
    totalMeters: totalTripMeters,
    progressPercent: tripProgressPercent,
    etaSeconds: tripEtaSeconds,
    activeRule: plan.length > 0 ? activeDistanceRule : null,
    legLengths,
  };
  const preflightNotices = [
    ...(!roadRoutingConfigured ? ["Configure Google Maps to calculate the driving route."] : []),
    ...(invalidEndpoints ? ["Set a source and destination to run a trip."] : []),
    ...(missingLocations.length > 0 ? [`Missing coordinates for ${missingLocations.map((stop) => stop.name).join(", ")}`] : []),
    ...(unrouted.length > 0 ? [`Unrouted legs include ${unrouted.join(", ")}`] : []),
    ...(missingAudio.length > 0 ? [`${hasAnyPrefix ? "Stage-only audio" : "LED-only announcements"} for ${missingAudio.map((stop) => stop.name).join(", ")}`] : []),
    ...(missingPrefixes.length > 0 ? [`Missing stage audio for ${missingPrefixes.join("; ")}`] : []),
    ...(road.error ? [road.error.message] : []),
  ];
  const readinessInfo: SimulationReadinessInfo = {
    isIdle: state.phase === "idle",
    isRouting: road.isRouting,
    hasRoad,
    totalStops: stops.length,
    mappedStops: stops.length - missingLocations.length,
    audioStops: stops.length - missingAudio.length,
    prefixesReady: missingPrefixes.length === 0,
    notices: preflightNotices,
    canRetryRoad: Boolean(road.error),
    onRetryRoad: road.retry,
  };

  function handleExportQaLog() {
    const payload = {
      routeNumber: snapshot.routeNumber,
      direction: snapshot.isReturn ? "return" : "outbound",
      exportedAt: new Date().toISOString(),
      rules: snapshot.rules,
      readiness: {
        totalStops: stops.length,
        mappedStops: stops.length - missingLocations.length,
        audioStops: stops.length - missingAudio.length,
        missingPrefixes,
        unroutedLegs: unrouted,
      },
      log: state.log,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(snapshot.routeNumber || "route").replaceAll(/[^a-zA-Z0-9_-]/g, "_")}_qa_log.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const tripStatus = state.phase === "finished"
    ? (state.active || state.queue.length ? "At destination · Announcements finishing" : "Trip complete")
    : state.phase === "paused"
      ? "Paused"
      : isTrip
        ? state.atStop
          ? `At ${stops[state.stop]?.name} · ${Math.ceil((STOP_DWELL_MS - state.dwellMs) / 1000)} s`
          : `To ${nextStop?.name} · ${meters(Math.max(0, (plan[state.stop]?.length ?? 0) - state.meters))} remaining`
        : state.phase === "playing" ? "Board-only preview" : "";

  const phaseLabel =
    state.phase === "playing"
      ? "Live"
      : state.phase === "paused"
        ? "Paused"
        : state.phase === "finished"
          ? "Complete"
          : "Ready";

  return (
    <section aria-label="Route simulator" className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface-sunken">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4 py-2 shadow-2xs select-none">
        {/* Left: Quiet Back & Editorial Simulator Identity */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="sm"
                  variant="neutral"
                  onClick={onExit}
                  className="shrink-0 border-transparent bg-transparent px-2 text-muted-foreground shadow-none hover:border-transparent hover:bg-accent hover:text-foreground"
                >
                  <ChevronLeft aria-hidden="true" data-icon="inline-start" />
                  Back
                </Button>
              }
            />
            <TooltipContent side="bottom" className="text-[11px] font-medium">
              Back to configuration
            </TooltipContent>
          </Tooltip>

          <Separator orientation="vertical" className="hidden sm:block h-5" />

          <div className="flex min-w-0 items-center gap-2.5">
            <span className="hidden sm:flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
              <MonitorPlay aria-hidden="true" className="size-4" />
            </span>

            <div className="flex min-w-0 flex-col justify-center leading-tight">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-sm font-bold tracking-tight text-foreground">
                  Route Simulator
                </h1>
                {snapshot.routeNumber && (
                  <span className="shrink-0 rounded-md border border-brand-border/70 bg-brand-subtle px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-subtle-foreground">
                    {snapshot.routeNumber}
                  </span>
                )}
                <span
                  className={
                    state.phase === "playing"
                      ? "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-subtle px-2 py-0.5 text-[11px] font-medium text-brand-subtle-foreground"
                      : state.phase === "paused"
                        ? "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-medium text-warning-subtle-foreground"
                        : state.phase === "finished"
                          ? "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success-subtle px-2 py-0.5 text-[11px] font-medium text-success-subtle-foreground"
                          : "hidden md:inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground"
                  }
                >
                  <span
                    className={
                      state.phase === "playing"
                        ? "size-1.5 rounded-full bg-primary animate-pulse"
                        : state.phase === "paused"
                          ? "size-1.5 rounded-full bg-warning"
                          : state.phase === "finished"
                            ? "size-1.5 rounded-full bg-success"
                            : "size-1.5 rounded-full bg-muted-foreground/60"
                    }
                  />
                  {phaseLabel}
                </span>
              </div>

              <div className="hidden sm:flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                {(snapshot.source || snapshot.destination) && (
                  <>
                    <span className="truncate max-w-[140px] font-medium text-foreground/80">
                      {snapshot.source || "Origin"}
                    </span>
                    <ArrowRight aria-hidden="true" className="size-3 shrink-0 text-brand-text" />
                    <span className="truncate max-w-[140px] font-medium text-foreground/80">
                      {snapshot.destination || "Destination"}
                    </span>
                  </>
                )}
                {snapshot.canUsePAS && (
                  <>
                    {(snapshot.source || snapshot.destination) && (
                      <span aria-hidden="true" className="text-border">·</span>
                    )}
                    <span className="shrink-0">
                      {snapshot.isReturn ? "Return" : "Outbound"}
                    </span>
                    {availableLanguages.length > 0 && (
                      <>
                        <span aria-hidden="true" className="text-border">·</span>
                        <span className="shrink-0 font-mono text-[11px] uppercase">
                          {availableLanguages.join(" → ")}
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Tiered Playback, Telemetry & Layout Controls */}
        <div className="ml-auto flex flex-wrap items-center gap-2" role="group" aria-label="Playback controls">
          {/* Primary Playback Actions */}
          {state.phase === "idle" ? (
            <div className="flex items-center gap-1.5">
              {snapshot.canUsePAS && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!hasRoad}
                  onClick={startTrip}
                  className="px-3.5 font-semibold shadow-xs"
                >
                  {road.isRouting ? <Spinner data-icon="inline-start" /> : <Play aria-hidden="true" data-icon="inline-start" />}
                  Start trip
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant={snapshot.canUsePAS ? "outline" : "primary"}
                className={
                  snapshot.canUsePAS
                    ? "border-border bg-card text-foreground shadow-2xs hover:border-brand-border hover:bg-accent"
                    : "px-3.5 font-semibold shadow-xs"
                }
                onClick={() => dispatch({ type: "start", mode: "boards" })}
              >
                <Monitor aria-hidden="true" className={snapshot.canUsePAS ? "size-3.5 text-brand-text" : "size-3.5"} data-icon="inline-start" />
                Preview boards
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {state.phase !== "finished" && (
                <Button
                  type="button"
                  size="sm"
                  className="px-3.5 font-semibold shadow-xs"
                  onClick={() => dispatch({ type: playing ? "pause" : "resume" })}
                >
                  {playing ? <Pause aria-hidden="true" data-icon="inline-start" /> : <Play aria-hidden="true" data-icon="inline-start" />}
                  {playing ? "Pause" : "Resume"}
                </Button>
              )}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      aria-label="Restart"
                      className="border-border bg-card text-muted-foreground shadow-2xs hover:border-brand-border hover:bg-accent hover:text-foreground"
                      onClick={() => dispatch({ type: "command", command: { kind: "restart" } })}
                    >
                      <RotateCcw aria-hidden="true" />
                    </Button>
                  }
                />
                <TooltipContent side="bottom" className="text-[11px] font-medium">
                  Restart simulation
                </TooltipContent>
              </Tooltip>
            </div>
          )}

          {/* Telemetry & Audio Tray */}
          {snapshot.canUsePAS && (
            <>
              <Separator orientation="vertical" className="hidden h-5 sm:block" />
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/75 bg-surface-sunken/70 p-0.5">
                <div className="flex items-center gap-1 pl-1.5 text-[11px] text-muted-foreground">
                  <Gauge aria-hidden="true" className="size-3.5 text-brand-text" />
                  <span className="sr-only" id={`${ids}-speed-label`}>Bus</span>
                  <Select value={String(speed)} onValueChange={(value) => { if (value) setSpeed(Number(value)); }}>
                    <SelectTrigger
                      size="sm"
                      id={`${ids}-speed`}
                      aria-labelledby={`${ids}-speed-label`}
                      className="h-7 w-[82px] border-transparent bg-transparent px-1.5 font-mono text-xs text-foreground shadow-none hover:bg-card"
                    >
                      <SelectValue>{`${speed} km/h`}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {[10, 20, 30, 40, 50, 60, 80].map((value) => (
                          <SelectItem key={value} value={String(value)}>{value} km/h</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <Separator orientation="vertical" className="h-4" />

                <div className="flex items-center gap-0.5 text-[11px] text-muted-foreground">
                  <span className="sr-only" id={`${ids}-scale-label`}>Speed</span>
                  <Select value={String(scale)} onValueChange={(value) => { if (value) setScale(Number(value)); }}>
                    <SelectTrigger
                      size="sm"
                      id={`${ids}-scale`}
                      aria-labelledby={`${ids}-scale-label`}
                      className="h-7 w-[58px] border-transparent bg-transparent px-1.5 font-mono text-xs text-foreground shadow-none hover:bg-card"
                    >
                      <SelectValue>{`${scale}×`}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {[1, 2, 5, 10, 20].map((value) => (
                          <SelectItem key={value} value={String(value)}>{value}×</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <Separator orientation="vertical" className="h-4" />

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        size="xs"
                        variant="neutral"
                        aria-label="Announcement audio"
                        aria-pressed={sound}
                        onClick={() => setSound(!sound)}
                        className={
                          sound
                            ? "h-7 border-border/70 bg-card px-2 text-foreground shadow-2xs hover:bg-card"
                            : "h-7 border-transparent bg-transparent px-2 text-muted-foreground shadow-none hover:border-transparent hover:bg-card hover:text-foreground"
                        }
                      >
                        {sound ? (
                          <Volume2 aria-hidden="true" className="size-3.5 text-brand-text" data-icon="inline-start" />
                        ) : (
                          <VolumeX aria-hidden="true" className="size-3.5" data-icon="inline-start" />
                        )}
                        Audio
                      </Button>
                    }
                  />
                  <TooltipContent side="bottom" className="text-[11px] font-medium">
                    {sound ? "Mute stop announcements" : "Unmute stop announcements"}
                  </TooltipContent>
                </Tooltip>
              </div>
            </>
          )}

          {/* Panel Visibility Segmented Switcher */}
          <Separator orientation="vertical" className="hidden h-5 sm:block" />
          <div
            role="group"
            aria-label="Panel visibility"
            className="flex items-center gap-0.5 rounded-lg border border-border/75 bg-surface-sunken/70 p-0.5"
          >
            {showMap && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="xs"
                      variant="neutral"
                      aria-label="Toggle map panel"
                      aria-pressed={showMapPanel}
                      disabled={showMapPanel && visiblePanelCount <= 1}
                      onClick={() => togglePanel("map")}
                      className={
                        showMapPanel
                          ? "h-7 border-border/70 bg-card px-2 text-foreground shadow-2xs hover:bg-card"
                          : "h-7 border-transparent bg-transparent px-2 text-muted-foreground shadow-none hover:border-transparent hover:bg-card/70 hover:text-foreground"
                      }
                    >
                      <MapIcon
                        aria-hidden="true"
                        className={showMapPanel ? "size-3.5 text-brand-text" : "size-3.5"}
                        data-icon="inline-start"
                      />
                      Map
                    </Button>
                  }
                />
                <TooltipContent side="bottom" className="text-[11px] font-medium">
                  {showMapPanel && visiblePanelCount <= 1 ? "At least one panel must stay visible" : showMapPanel ? "Hide map panel" : "Show map panel"}
                </TooltipContent>
              </Tooltip>
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="xs"
                    variant="neutral"
                    aria-label="Toggle boards panel"
                    aria-pressed={showBoardsPanel}
                    disabled={showBoardsPanel && visiblePanelCount <= 1}
                    onClick={() => togglePanel("boards")}
                    className={
                      showBoardsPanel
                        ? "h-7 border-border/70 bg-card px-2 text-foreground shadow-2xs hover:bg-card"
                        : "h-7 border-transparent bg-transparent px-2 text-muted-foreground shadow-none hover:border-transparent hover:bg-card/70 hover:text-foreground"
                    }
                  >
                    <Monitor
                      aria-hidden="true"
                      className={showBoardsPanel ? "size-3.5 text-brand-text" : "size-3.5"}
                      data-icon="inline-start"
                    />
                    Boards
                  </Button>
                }
              />
              <TooltipContent side="bottom" className="text-[11px] font-medium">
                {showBoardsPanel && visiblePanelCount <= 1 ? "At least one panel must stay visible" : showBoardsPanel ? "Hide boards panel" : "Show boards panel"}
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="xs"
                    variant="neutral"
                    aria-label="Toggle queues panel"
                    aria-pressed={showQueuesPanel}
                    disabled={showQueuesPanel && visiblePanelCount <= 1}
                    onClick={() => togglePanel("queues")}
                    className={
                      showQueuesPanel
                        ? "h-7 border-border/70 bg-card px-2 text-foreground shadow-2xs hover:bg-card"
                        : "h-7 border-transparent bg-transparent px-2 text-muted-foreground shadow-none hover:border-transparent hover:bg-card/70 hover:text-foreground"
                    }
                  >
                    <ListOrdered
                      aria-hidden="true"
                      className={showQueuesPanel ? "size-3.5 text-brand-text" : "size-3.5"}
                      data-icon="inline-start"
                    />
                    Queues
                  </Button>
                }
              />
              <TooltipContent side="bottom" className="text-[11px] font-medium">
                {showQueuesPanel && visiblePanelCount <= 1 ? "At least one panel must stay visible" : showQueuesPanel ? "Hide queues panel" : "Show queues panel"}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col p-3">
        <ResizablePanelGroup
          groupRef={panelGroupRef}
          orientation={horizontal ? "horizontal" : "vertical"}
          className="h-full min-h-0 flex-1"
        >
          {showMap && (
            <>
              <ResizablePanel
                id="simulation-map"
                defaultSize={mapDefaultSize}
                minSize={horizontal ? 270 : 300}
                collapsible
                collapsedSize={0}
                className={!showMapPanel ? "hidden" : "flex min-h-0 flex-col"}
              >
                <div role="region" aria-label="Route navigation" className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-surface">
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-info/35 bg-info-subtle text-info-subtle-foreground">
                        <Navigation aria-hidden="true" className="size-3.5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate text-xs font-semibold tracking-tight text-foreground">
                          Live Route Map
                        </h2>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {stops.length} stops · {snapshot.isReturn ? "Return direction" : "Outbound direction"}
                        </p>
                      </div>
                    </div>
                    {tripStatus && (
                      <Badge variant={playing ? "brand" : "secondary"} className="max-w-[220px] truncate text-[10px]">
                        {tripStatus}
                      </Badge>
                    )}
                  </div>
                  <div className="relative min-h-0 flex-1 bg-background">
                    <div className="absolute inset-0">
                      <Suspense fallback={<p role="status" className="p-3 text-sm text-muted-foreground">Loading route map…</p>}>
                        <LazyJourneyRouteMap
                          stops={stops}
                          isReturn={snapshot.isReturn}
                          timeline={mapFallback}
                          resolvedRoadRoute={activeRoad}
                          headless
                          navigationControls={navigationControls}
                          announcementMarkers={announcementMarkers}
                          showAnnouncementMarkers={showAnnouncements}
                          bottomLeftOverlay={tripStatus ? (
                            <p className="pointer-events-none rounded-xl border border-border bg-card px-2.5 py-1 text-xs font-medium text-card-foreground shadow-elevated">
                              {tripStatus}
                            </p>
                          ) : undefined}
                          liveBus={liveBus}
                        />
                      </Suspense>
                    </div>
                    <SimulationMapHud
                      followBus={followBus}
                      onToggleFollowBus={() => setFollowBus((prev) => !prev)}
                      is3D={is3D}
                      onToggle3D={() => setIs3D((prev) => !prev)}
                      turnHud={turnHud}
                      onToggleTurnHud={() => setTurnHud((prev) => !prev)}
                      voice={voice}
                      onToggleVoice={() => setVoice((prev) => !prev)}
                      showAnnouncements={showAnnouncements}
                      onToggleAnnouncements={() => setShowAnnouncements((prev) => !prev)}
                      canShowAnnouncements={snapshot.canUsePAS}
                      onFitRoute={() => {
                        setFollowBus(false);
                        setFitRequestKey((key) => key + 1);
                      }}
                      onZoomIn={() => {
                        setFollowBus(false);
                        setZoomRequest({ delta: 1 });
                      }}
                      onZoomOut={() => {
                        setFollowBus(false);
                        setZoomRequest({ delta: -1 });
                      }}
                    />
                  </div>
                </div>
              </ResizablePanel>
              <ResizableHandle
                withHandle
                aria-label="Resize map panel"
                className={
                  !(showMapPanel && (showBoardsPanel || showQueuesPanel))
                    ? "hidden"
                    : "bg-transparent aria-[orientation=horizontal]:h-3 aria-[orientation=vertical]:w-3"
                }
              />
            </>
          )}
          <ResizablePanel
            id="simulation-boards"
            defaultSize={boardsDefaultSize}
            minSize={horizontal ? 238 : 340}
            collapsible
            collapsedSize={0}
            className={!showBoardsPanel ? "hidden" : "flex min-h-0 flex-col"}
          >
            <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-surface">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-brand-border bg-brand-subtle text-brand-subtle-foreground">
                    <Monitor aria-hidden="true" className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-xs font-semibold tracking-tight text-foreground">
                      LED Signboards
                    </h2>
                    <p className="truncate text-[11px] text-muted-foreground">
                      Live hardware matrix preview
                    </p>
                  </div>
                </div>
                <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                  {EXTERIOR_BOARDS.length + 1} Boards
                </Badge>
              </div>
              <div className={showMapPanel || !showQueuesPanel ? "grid min-h-0 flex-1 min-w-0 auto-rows-max gap-3 overflow-y-auto bg-background p-3 sm:grid-cols-2 lg:grid-cols-1" : "grid min-h-0 flex-1 min-w-0 auto-rows-max gap-3 overflow-y-auto bg-background p-3 sm:grid-cols-2"}>
                {EXTERIOR_BOARDS.map(([key, label]) => {
                  const frame = exterior[key];
                  const slideCount = snapshot.boards[key].length;
                  return (
                    <section key={key} aria-label={`${label} board`} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
                      <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-card px-3 py-2">
                        <h3 className="text-xs font-semibold tracking-tight text-foreground">{label} Display</h3>
                        <div className="flex items-center gap-1.5">
                          {frame?.slide && (
                            <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
                              {frame.slide.width}×{frame.slide.height}
                            </Badge>
                          )}
                          <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
                            {slideCount > 0 ? `${(frame?.index ?? 0) + 1}/${slideCount}` : "0"}
                          </Badge>
                        </div>
                      </div>
                      <div className="flex min-w-0 flex-col justify-center bg-card px-3 py-2.5">
                        <SimulationBoard key={frame?.index} slide={frame?.slide} splitRoute={snapshot.splitRoute} paused={!playing} />
                      </div>
                    </section>
                  );
                })}
                <section aria-label="Internal board" className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
                  <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-card px-3 py-2">
                    <h3 className="text-xs font-semibold tracking-tight text-foreground">Internal Display</h3>
                    <div className="flex items-center gap-1.5">
                      {state.active && (
                        <Badge variant="brand" className="h-4 px-1.5 text-[10px]">
                          PAS Active
                        </Badge>
                      )}
                      {rotation[0]?.slide && (
                        <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
                          {rotation[0].slide.width}×{rotation[0].slide.height}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-col justify-center bg-card px-3 py-2.5">
                    <SimulationInternal
                      slide={rotation[0]?.slide}
                      internalSlides={snapshot.boards.internal}
                      stops={stops}
                      state={state}
                      splitRoute={snapshot.splitRoute}
                      sound={sound}
                      scale={scale}
                      dispatch={dispatch}
                    />
                  </div>
                </section>
              </div>
            </div>
          </ResizablePanel>
          <ResizableHandle
            withHandle
            aria-label="Resize signboards and queues"
            className={
              !(showBoardsPanel && showQueuesPanel)
                ? "hidden"
                : "bg-transparent aria-[orientation=horizontal]:h-3 aria-[orientation=vertical]:w-3"
            }
          />
          <ResizablePanel
            id="simulation-queues"
            defaultSize={queuesDefaultSize}
            minSize={horizontal ? 206 : 210}
            collapsible
            collapsedSize={0}
            className={!showQueuesPanel ? "hidden" : "flex min-h-0 flex-col"}
          >
            <SimulationQueues
              boards={snapshot.boards}
              exteriorIndices={{
                front: exterior.front?.index ?? 0,
                rear: exterior.rear?.index ?? 0,
                side: exterior.side?.index ?? 0,
                side_b: exterior.side_b?.index ?? 0,
              }}
              rotation={rotation}
              state={state}
              stops={stops}
              canUsePAS={snapshot.canUsePAS}
              tripMetrics={tripMetrics}
              readiness={readinessInfo}
              announcementLog={
                <AnnouncementLog
                  state={state}
                  stops={stops}
                  routeNumber={snapshot.routeNumber}
                  isReturn={snapshot.isReturn}
                  onExportQaLog={handleExportQaLog}
                />
              }
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </section>
  );
}
