import { Suspense, useEffect, useId, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronLeft, Download, Eye, EyeOff, History, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useGroupRef } from "react-resizable-panels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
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
    <details className="group rounded-xl border border-border/80 bg-surface-sunken/40">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-foreground select-none">
        <span className="flex items-center gap-1.5">
          <History aria-hidden="true" className="size-3.5 text-muted-foreground" />
          Announcement log
        </span>
        <span className="flex items-center gap-1.5">
          {warningCount > 0 && (
            <Badge variant="warning" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
              {warningCount} warn
            </Badge>
          )}
          <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
            {state.log.length}
          </Badge>
          <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className="space-y-2 border-t border-border/70 p-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {([
              ["all", "All"],
              ["played", "Played"],
              ["skipped", `Skipped (${skippedCount})`],
              ["warnings", `Warnings (${warningCount})`],
            ] as const).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                size="xs"
                variant={filter === key ? "secondary" : "neutral"}
                className="px-2 text-[11px]"
                onClick={() => setFilter(key)}
              >
                {label}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            size="xs"
            variant="neutral"
            className="px-2 text-[11px]"
            aria-label={`Export QA log for ${routeNumber || "route"} ${isReturn ? "return" : "outbound"}`}
            onClick={onExportQaLog}
          >
            <Download className="size-3" data-icon="inline-start" />
            QA JSON
          </Button>
        </div>

        {filteredLog.length ? (
          <ol className="flex max-h-48 flex-col gap-1.5 overflow-auto text-xs">
            {filteredLog.map(({ kind, stop, cue, played }, index) => (
              <li key={`${state.run}-${state.log.length - index}-${kind}`} className="flex flex-col gap-1 rounded-lg border border-border/70 bg-card px-2.5 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-foreground">{stops[stop]?.name ?? `Stop ${stop + 1}`}</span>
                  <Badge variant={LOG_BADGE_VARIANT[kind]} className="h-4 shrink-0 px-1.5 text-[10px]">
                    {kind}
                  </Badge>
                </div>
                {(cue || played) && (
                  <p className="text-[11px] text-muted-foreground">
                    {cue && <><span className="capitalize font-medium text-foreground/80">{cue.stage}</span> · Rule {meters(cue.threshold)} · Trigger {meters(cue.crossed)} into leg {cue.leg + 1}</>}
                    {played && <> · Played at {meters(played.meters)} into leg {played.leg + 1}</>}
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-2 text-center text-xs text-muted-foreground">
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
    side: timedSlide(snapshot.boards.side, state.elapsedMs),
    rear: timedSlide(snapshot.boards.rear, state.elapsedMs),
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

  return (
    <section aria-label="Route simulator" className="flex min-h-0 flex-1 flex-col overflow-auto bg-background">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b bg-card px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button type="button" size="sm" variant="neutral" onClick={onExit}>
                  <ChevronLeft aria-hidden="true" data-icon="inline-start" />
                  Back
                </Button>
              }
            />
            <TooltipContent side="bottom" className="text-[11px] font-medium">
              Back to configuration
            </TooltipContent>
          </Tooltip>
          <Separator orientation="vertical" className="h-5" />
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <h1 className="text-sm font-semibold tracking-tight">Route Simulator</h1>
            {snapshot.routeNumber && (
              <Badge variant="brand" className="font-mono">{snapshot.routeNumber}</Badge>
            )}
            {snapshot.canUsePAS && (
              <>
                <Badge variant="outline">{snapshot.isReturn ? "Return" : "Outbound"}</Badge>
                {availableLanguages.length > 1 && (
                  <Badge variant="secondary" className="font-mono uppercase">
                    {availableLanguages.join(" → ")}
                  </Badge>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Playback controls">
          {state.phase === "idle" ? (
            <div className="flex items-center gap-1.5">
              {snapshot.canUsePAS && (
                <Button type="button" size="sm" disabled={!hasRoad} onClick={startTrip}>
                  {road.isRouting ? <Spinner data-icon="inline-start" /> : <Play aria-hidden="true" data-icon="inline-start" />}
                  Start trip
                </Button>
              )}
              <Button type="button" size="sm" variant={snapshot.canUsePAS ? "neutral" : "primary"} onClick={() => dispatch({ type: "start", mode: "boards" })}>
                Preview boards
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {state.phase !== "finished" && (
                <Button type="button" size="sm" onClick={() => dispatch({ type: playing ? "pause" : "resume" })}>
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
                      variant="neutral"
                      aria-label="Restart"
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

          {snapshot.canUsePAS && (
            <>
              <Separator orientation="vertical" className="hidden h-5 sm:block" />
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="font-medium" id={`${ids}-speed-label`}>Bus</span>
                  <Select value={String(speed)} onValueChange={(value) => { if (value) setSpeed(Number(value)); }}>
                    <SelectTrigger size="sm" id={`${ids}-speed`} aria-labelledby={`${ids}-speed-label`} className="w-[88px] text-xs">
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
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="font-medium" id={`${ids}-scale-label`}>Speed</span>
                  <Select value={String(scale)} onValueChange={(value) => { if (value) setScale(Number(value)); }}>
                    <SelectTrigger size="sm" id={`${ids}-scale`} aria-labelledby={`${ids}-scale-label`} className="w-[72px] text-xs">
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
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        size="sm"
                        variant={sound ? "secondary" : "neutral"}
                        aria-label="Announcement audio"
                        aria-pressed={sound}
                        onClick={() => setSound(!sound)}
                      >
                        {sound ? <Volume2 aria-hidden="true" data-icon="inline-start" /> : <VolumeX aria-hidden="true" data-icon="inline-start" />}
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

          <Separator orientation="vertical" className="hidden h-5 sm:block" />
          <ButtonGroup aria-label="Panel visibility">
            {showMap && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="sm"
                      variant={showMapPanel ? "secondary" : "neutral"}
                      aria-label="Toggle map panel"
                      aria-pressed={showMapPanel}
                      disabled={showMapPanel && visiblePanelCount <= 1}
                      onClick={() => togglePanel("map")}
                    >
                      {showMapPanel ? <Eye aria-hidden="true" data-icon="inline-start" /> : <EyeOff aria-hidden="true" data-icon="inline-start" />}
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
                    size="sm"
                    variant={showBoardsPanel ? "secondary" : "neutral"}
                    aria-label="Toggle boards panel"
                    aria-pressed={showBoardsPanel}
                    disabled={showBoardsPanel && visiblePanelCount <= 1}
                    onClick={() => togglePanel("boards")}
                  >
                    {showBoardsPanel ? <Eye aria-hidden="true" data-icon="inline-start" /> : <EyeOff aria-hidden="true" data-icon="inline-start" />}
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
                    size="sm"
                    variant={showQueuesPanel ? "secondary" : "neutral"}
                    aria-label="Toggle queues panel"
                    aria-pressed={showQueuesPanel}
                    disabled={showQueuesPanel && visiblePanelCount <= 1}
                    onClick={() => togglePanel("queues")}
                  >
                    {showQueuesPanel ? <Eye aria-hidden="true" data-icon="inline-start" /> : <EyeOff aria-hidden="true" data-icon="inline-start" />}
                    Queues
                  </Button>
                }
              />
              <TooltipContent side="bottom" className="text-[11px] font-medium">
                {showQueuesPanel && visiblePanelCount <= 1 ? "At least one panel must stay visible" : showQueuesPanel ? "Hide queues panel" : "Show queues panel"}
              </TooltipContent>
            </Tooltip>
          </ButtonGroup>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
        <ResizablePanelGroup
          groupRef={panelGroupRef}
          orientation={horizontal ? "horizontal" : "vertical"}
          className={showMapPanel ? "min-h-[66rem] flex-1 lg:min-h-[28rem]" : "min-h-[44rem] flex-1 lg:min-h-[24rem]"}
        >
          {showMap && (
            <>
              <ResizablePanel
                id="simulation-map"
                defaultSize={mapDefaultSize}
                minSize={horizontal ? 270 : 300}
                collapsible
                collapsedSize={0}
                className={!showMapPanel ? "hidden" : undefined}
              >
                <div role="region" aria-label="Route navigation" className="relative h-full min-w-0 overflow-hidden rounded-lg border">
                  <div className="absolute inset-0">
                    <Suspense fallback={<p role="status" className="p-3 text-sm">Loading route map…</p>}>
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
                          <p className="pointer-events-none rounded-xl border border-border bg-card/95 px-2.5 py-1 text-xs font-medium text-card-foreground shadow-md backdrop-blur-sm">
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
              </ResizablePanel>
              <ResizableHandle
                withHandle
                aria-label="Resize map panel"
                className={
                  !(showMapPanel && (showBoardsPanel || showQueuesPanel))
                    ? "hidden"
                    : "bg-transparent aria-[orientation=horizontal]:h-2 aria-[orientation=vertical]:w-2"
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
            className={!showBoardsPanel ? "hidden" : undefined}
          >
            <div className={showMapPanel || !showQueuesPanel ? "grid h-full min-w-0 auto-rows-max gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-1" : "grid h-full min-w-0 auto-rows-max gap-3 overflow-y-auto sm:grid-cols-2"}>
              {EXTERIOR_BOARDS.map(([key, label]) => {
                const frame = exterior[key];
                return (
                  <section key={key} aria-label={`${label} board`} className="flex min-w-0 flex-col gap-1">
                    <h2 className="px-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</h2>
                    <div className="flex min-w-0 flex-col justify-center rounded-xl border bg-card px-3 py-2 shadow-2xs">
                      <SimulationBoard key={frame?.index} slide={frame?.slide} splitRoute={snapshot.splitRoute} paused={!playing} />
                    </div>
                  </section>
                );
              })}
              <section aria-label="Internal board" className="flex min-w-0 flex-col gap-1">
                <h2 className="px-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Internal</h2>
                <div className="flex min-w-0 flex-col justify-center rounded-xl border bg-card px-3 py-2 shadow-2xs">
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
          </ResizablePanel>
          <ResizableHandle
            withHandle
            aria-label="Resize signboards and queues"
            className={
              !(showBoardsPanel && showQueuesPanel)
                ? "hidden"
                : "bg-transparent aria-[orientation=horizontal]:h-2 aria-[orientation=vertical]:w-2"
            }
          />
          <ResizablePanel
            id="simulation-queues"
            defaultSize={queuesDefaultSize}
            minSize={horizontal ? 206 : 210}
            collapsible
            collapsedSize={0}
            className={!showQueuesPanel ? "hidden" : undefined}
          >
            <SimulationQueues
              boards={snapshot.boards}
              exteriorIndices={{ front: exterior.front?.index ?? 0, side: exterior.side?.index ?? 0, rear: exterior.rear?.index ?? 0 }}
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
