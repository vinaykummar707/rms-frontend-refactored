import { memo } from "react";
import {
  Check,
  CheckCircle2,
  CircleAlert,
  Clock,
  ListOrdered,
  Monitor,
  Radio,
  RefreshCw,
  Route as RouteIcon,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { KioskPasStage } from "@/features/busKiosk/utils/pasAudioPlayer";
import type { PasDistanceBucket } from "@/features/routes/utils/pasAnnouncementDistances";
import { formatNavDuration } from "@/features/routes/utils/turnByTurnNavigation";
import type { Simulation } from "@/shared/types/routeConfigV2";
import { cn } from "cn";
import { getChainedSlidesForStage, type TripState, internalRotation } from "../utils/routeSimulation";
import type { prepareSimulationStops } from "../utils/routeSimulationMedia";
import { simulationSlideText } from "./SimulationBoard";

export const EXTERIOR_BOARDS = [["front", "Front"], ["side", "Side"], ["rear", "Rear"]] as const;
const QUEUE_BOARDS = [...EXTERIOR_BOARDS, ["internal", "Internal"]] as const;
type ExteriorBoard = (typeof EXTERIOR_BOARDS)[number][0];

export interface SimulationTripMetrics {
  coveredMeters: number;
  totalMeters: number;
  progressPercent: number;
  etaSeconds: number | null;
  activeRule: PasDistanceBucket | null;
  legLengths: number[];
}

export interface SimulationReadinessInfo {
  isIdle: boolean;
  isRouting: boolean;
  hasRoad: boolean;
  totalStops: number;
  mappedStops: number;
  audioStops: number;
  prefixesReady: boolean;
  notices: string[];
  canRetryRoad: boolean;
  onRetryRoad: () => void;
}

const SLIDE_LABELS: Partial<Record<Simulation["type"], string>> = {
  route: "Route info",
  "special message": "Special message",
  slogan: "Slogan",
  stop: "Stop announcement",
};

const STAGE_BADGES: Record<KioskPasStage, { label: string; variant: "info" | "warning" | "success" }> = {
  next: { label: "Next", variant: "info" },
  arriving: { label: "Arriving", variant: "warning" },
  current: { label: "Current", variant: "success" },
};

const PHASE_BADGE: Record<TripState["phase"], { label: string; variant: "outline" | "brand" | "warning" | "success" }> = {
  idle: { label: "Ready", variant: "outline" },
  playing: { label: "Playing", variant: "brand" },
  paused: { label: "Paused", variant: "warning" },
  finished: { label: "Complete", variant: "success" },
};

function RadialDonut({
  value,
  max = 100,
  size = 64,
  strokeWidth = 6,
  tone = "primary",
  centerLabel,
  subLabel,
  ariaLabel,
}: {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  tone?: "primary" | "success" | "warning";
  centerLabel: string;
  subLabel?: string;
  ariaLabel: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeRatio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const dashOffset = circumference * (1 - safeRatio);
  const strokeToneClass =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : "text-brand-text";

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-muted/35"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={strokeToneClass}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-mono text-xs font-bold tabular-nums text-foreground">
          {centerLabel}
        </span>
        {subLabel && (
          <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
            {subLabel}
          </span>
        )}
      </div>
    </div>
  );
}

function QueueSection({
  title,
  count,
  subtitle,
  children,
}: {
  title: string;
  count: number;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </h3>
          {subtitle && (
            <span className="truncate text-[10px] font-medium text-muted-foreground/80">
              · {subtitle}
            </span>
          )}
        </div>
        <Badge variant="outline" className="h-4 shrink-0 px-1.5 font-mono text-[10px] tabular-nums">
          {count}
        </Badge>
      </div>
      {children}
    </div>
  );
}

function EmptyQueueState({ message }: { message: string }) {
  return (
    <p className="rounded-xl border border-dashed border-border/80 bg-surface-sunken/30 px-3 py-3 text-center text-xs text-muted-foreground">
      {message}
    </p>
  );
}

function TimelineQueueItem({
  order,
  title,
  subtitle,
  stage,
  status,
  active,
  isLast,
  meta,
}: {
  order: number;
  title: string;
  subtitle?: string;
  stage?: KioskPasStage;
  status?: string;
  active?: boolean;
  isLast?: boolean;
  meta?: React.ReactNode;
}) {
  const stageMeta = stage ? STAGE_BADGES[stage] : null;
  return (
    <li
      aria-current={active ? "true" : undefined}
      className="relative flex items-stretch gap-2"
    >
      <div className="relative flex w-5 shrink-0 flex-col items-center">
        <span
          aria-hidden="true"
          className={cn(
            "relative z-10 mt-2 flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold tabular-nums",
            active
              ? "border-primary bg-primary text-primary-foreground shadow-2xs ring-2 ring-primary/20"
              : "border-border bg-card text-muted-foreground",
          )}
        >
          {order}
        </span>
        {!isLast && (
          <span
            aria-hidden="true"
            className={cn(
              "my-0.5 w-px flex-1",
              active ? "bg-primary/40" : "bg-border/80",
            )}
          />
        )}
      </div>
      <div
        className={cn(
          "min-w-0 flex-1 rounded-lg border px-2.5 py-2 transition-colors",
          !isLast && "mb-1.5",
          active
            ? "border-brand-border bg-card shadow-2xs ring-1 ring-primary/15"
            : "border-border/75 bg-card/85 hover:border-border",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="wrap-break-word text-xs font-semibold leading-snug text-foreground">
            {title}
          </p>
          {status && (
            <Badge variant={active ? "default" : "secondary"} className="h-4 shrink-0 px-1.5 text-[10px]">
              {status}
            </Badge>
          )}
        </div>
        {(stageMeta || subtitle) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {stageMeta && (
              <Badge variant={stageMeta.variant} className="h-4 px-1.5 text-[10px]">
                {stageMeta.label}
              </Badge>
            )}
            {subtitle && (
              <span className="text-[11px] text-muted-foreground">{subtitle}</span>
            )}
          </div>
        )}
        {meta}
      </div>
    </li>
  );
}

function SlideItem({
  order,
  slide,
  index,
  status,
  active,
  isLast,
}: {
  order: number;
  slide: Simulation;
  index: number;
  status?: string;
  active?: boolean;
  isLast?: boolean;
}) {
  const primaryZone = Object.values(slide.texts).find((zone) => Boolean(zone?.text?.trim()));
  const effectChip = primaryZone?.scrollType === "Fixed" ? "Static" : primaryZone?.scrollType;
  const langChip = primaryZone?.language?.toUpperCase();

  return (
    <TimelineQueueItem
      order={order}
      title={simulationSlideText(slide) || `Slide ${index + 1}`}
      subtitle={SLIDE_LABELS[slide.type] || "Route info"}
      status={status}
      active={active}
      isLast={isLast}
      meta={
        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
          <span className="rounded border border-border/70 bg-surface-sunken px-1.5 py-0.5 font-mono tabular-nums">
            {slide.width}×{slide.height}
          </span>
          {langChip && (
            <span className="rounded border border-border/70 bg-surface-sunken px-1.5 py-0.5 font-mono uppercase">
              {langChip}
            </span>
          )}
          {effectChip && (
            <span className="rounded border border-border/70 bg-surface-sunken px-1.5 py-0.5">
              {effectChip}
            </span>
          )}
          {slide.audioFileUrl && (
            <span className="inline-flex items-center gap-0.5 rounded border border-info/30 bg-info-subtle px-1.5 py-0.5 font-medium text-info-subtle-foreground">
              <Volume2 aria-hidden="true" className="size-2.5" />
              Audio
            </span>
          )}
        </div>
      }
    />
  );
}

const StopTimeline = memo(function StopTimeline({
  stops,
  currentStop,
  phase,
  atStop,
  legLengths,
}: {
  stops: ReturnType<typeof prepareSimulationStops>;
  currentStop: number;
  phase: TripState["phase"];
  atStop: boolean;
  legLengths: number[];
}) {
  return (
    <ol className="flex max-h-48 flex-col overflow-y-auto pr-1" aria-label="Route stop timeline">
      {stops.map((stop, idx) => {
        const isPassed = idx < currentStop || phase === "finished";
        const isCurrent = idx === currentStop && phase !== "finished";
        const isLast = idx === stops.length - 1;
        const legMeters = idx > 0 ? legLengths[idx - 1] ?? 0 : 0;

        return (
          <li key={idx} className="relative flex items-stretch gap-2.5">
            <div className="relative flex w-5 shrink-0 flex-col items-center">
              <span
                aria-hidden="true"
                className={cn(
                  "relative z-10 mt-1.5 flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold tabular-nums",
                  isCurrent
                    ? "border-primary bg-primary text-primary-foreground ring-3 ring-primary/20"
                    : isPassed
                      ? "border-success bg-success-subtle text-success-subtle-foreground"
                      : "border-border bg-card text-muted-foreground",
                )}
              >
                {isPassed ? (
                  <Check className="size-2.5" />
                ) : isCurrent ? (
                  <span className="size-1.5 rounded-full bg-primary-foreground animate-pulse" />
                ) : (
                  idx + 1
                )}
              </span>
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "my-0.5 w-0.5 flex-1 rounded-full",
                    isPassed ? "bg-success/50" : "bg-border",
                  )}
                />
              )}
            </div>

            <div
              className={cn(
                "min-w-0 flex-1 rounded-lg border px-2 py-1.5",
                !isLast && "mb-1.5",
                isCurrent
                  ? "border-brand-border bg-brand-subtle/35 shadow-2xs"
                  : isPassed
                    ? "border-border/60 bg-card/60 text-muted-foreground"
                    : "border-border/70 bg-card/85",
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={cn(
                    "truncate text-[11px] font-medium",
                    isCurrent ? "font-semibold text-foreground" : isPassed ? "text-muted-foreground" : "text-foreground",
                  )}
                  title={stop.name}
                >
                  {stop.name}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {stop.hasStopAudio ? (
                    <Volume2 aria-label="Audio ready" className="size-3 text-success" />
                  ) : (
                    <VolumeX aria-label="Audio missing" className="size-3 text-warning" />
                  )}
                  {isCurrent && (
                    <Badge variant={atStop ? "success" : "brand"} className="h-4 px-1.5 text-[9px]">
                      {phase === "idle" ? "Start" : atStop ? "At stop" : "En route"}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                <span className="uppercase tracking-wide">{stop.role}</span>
                {legMeters > 0 && (
                  <span className="font-mono tabular-nums">
                    +{(legMeters / 1000).toFixed(2)} km
                  </span>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
});

function ReadinessSection({ readiness }: { readiness: SimulationReadinessInfo }) {
  const coordsReady = readiness.mappedStops === readiness.totalStops && readiness.totalStops > 0;
  const audioReady = readiness.audioStops === readiness.totalStops && readiness.totalStops > 0;
  const roadReady = readiness.hasRoad;
  const prefixesReady = readiness.prefixesReady;
  const checks = [coordsReady, roadReady, audioReady, prefixesReady];
  const passedCount = checks.filter(Boolean).length;
  const allReady = passedCount === checks.length;

  return (
    <div className="flex flex-col gap-1.5" aria-label="Trip preflight readiness">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Readiness
        </h3>
        <Badge variant={allReady ? "success" : "warning"} className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
          {passedCount}/4 ready
        </Badge>
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-border/70 bg-surface-sunken/45 p-2.5">
        <div className="flex items-center gap-3">
          <RadialDonut
            value={passedCount}
            max={4}
            size={54}
            strokeWidth={5}
            tone={allReady ? "success" : "warning"}
            centerLabel={`${passedCount}/4`}
            subLabel="Checks"
            ariaLabel={`Readiness ${passedCount} of 4 checks passed`}
          />

          <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 text-[10px]">
            <div
              className={cn(
                "flex items-center gap-1 rounded-lg border px-1.5 py-1",
                coordsReady
                  ? "border-success/30 bg-success-subtle/60 text-success-subtle-foreground"
                  : "border-warning/40 bg-warning-subtle/60 text-warning-subtle-foreground",
              )}
            >
              {coordsReady ? <CheckCircle2 className="size-3 shrink-0" /> : <CircleAlert className="size-3 shrink-0" />}
              <span className="truncate font-medium">
                Coords {readiness.mappedStops}/{readiness.totalStops}
              </span>
            </div>

            <div
              className={cn(
                "flex items-center gap-1 rounded-lg border px-1.5 py-1",
                roadReady
                  ? "border-success/30 bg-success-subtle/60 text-success-subtle-foreground"
                  : "border-warning/40 bg-warning-subtle/60 text-warning-subtle-foreground",
              )}
            >
              {roadReady ? <CheckCircle2 className="size-3 shrink-0" /> : <CircleAlert className="size-3 shrink-0" />}
              <span className="truncate font-medium">
                {readiness.isRouting ? "Routing…" : roadReady ? "Road Ready" : "No Road"}
              </span>
            </div>

            <div
              className={cn(
                "flex items-center gap-1 rounded-lg border px-1.5 py-1",
                audioReady
                  ? "border-success/30 bg-success-subtle/60 text-success-subtle-foreground"
                  : "border-warning/40 bg-warning-subtle/60 text-warning-subtle-foreground",
              )}
            >
              {audioReady ? <CheckCircle2 className="size-3 shrink-0" /> : <CircleAlert className="size-3 shrink-0" />}
              <span className="truncate font-medium">
                Audio {readiness.audioStops}/{readiness.totalStops}
              </span>
            </div>

            <div
              className={cn(
                "flex items-center gap-1 rounded-lg border px-1.5 py-1",
                prefixesReady
                  ? "border-success/30 bg-success-subtle/60 text-success-subtle-foreground"
                  : "border-warning/40 bg-warning-subtle/60 text-warning-subtle-foreground",
              )}
            >
              {prefixesReady ? <CheckCircle2 className="size-3 shrink-0" /> : <CircleAlert className="size-3 shrink-0" />}
              <span className="truncate font-medium">
                {prefixesReady ? "Prefixes OK" : "No Prefixes"}
              </span>
            </div>
          </div>
        </div>

        {readiness.notices.length > 0 && (
          <details open={readiness.isIdle} className="rounded-lg border border-warning/30 bg-warning-subtle/35 px-2 py-1.5 text-[11px] text-muted-foreground">
            <summary className="cursor-pointer select-none font-medium text-warning-subtle-foreground">
              {readiness.notices.length} preflight {readiness.notices.length === 1 ? "notice" : "notices"}
            </summary>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
              {readiness.notices.map((notice, idx) => (
                <li key={idx}>{notice}</li>
              ))}
            </ul>
            {readiness.canRetryRoad && (
              <Button
                type="button"
                size="xs"
                variant="secondary"
                className="mt-2 h-6 px-2 text-[11px]"
                onClick={readiness.onRetryRoad}
              >
                <RefreshCw className="size-3" data-icon="inline-start" />
                Retry routing
              </Button>
            )}
          </details>
        )}
      </div>
    </div>
  );
}

export function SimulationQueues({
  boards,
  exteriorIndices,
  rotation,
  state,
  stops,
  canUsePAS,
  tripMetrics,
  readiness,
  announcementLog,
}: {
  boards: Record<ExteriorBoard | "internal", Simulation[]>;
  exteriorIndices: Record<ExteriorBoard, number>;
  rotation: ReturnType<typeof internalRotation>;
  state: TripState;
  stops: ReturnType<typeof prepareSimulationStops>;
  canUsePAS: boolean;
  tripMetrics?: SimulationTripMetrics;
  readiness?: SimulationReadinessInfo;
  announcementLog: React.ReactNode;
}) {
  const { active, phase, queue } = state;
  const running = phase === "playing" || phase === "paused";
  const playbackLabel = phase === "paused" ? "Paused" : "Playing";
  const phaseBadge = PHASE_BADGE[phase];
  const pasCount = (active ? 1 : 0) + queue.length;
  const chainedSlides = boards.internal.filter((slide) => {
    const type = (slide.type || "route").trim().toLowerCase();
    return type !== "route" && type !== "stop" && Boolean(slide.chainAfterStopStage);
  });
  const activeChainedSlides = active ? getChainedSlidesForStage(boards.internal, active.cue.stage) : [];
  const totalStops = stops.length;
  const completedStops = phase === "finished" ? totalStops : Math.min(totalStops, state.stop + (state.atStop ? 1 : 0));

  return (
    <section
      aria-label="Playback queues"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <ListOrdered aria-hidden="true" className="size-4 shrink-0 text-brand-text" />
          <h2 className="truncate text-sm font-semibold tracking-tight">Playback queues</h2>
        </div>
        <Badge variant={phaseBadge.variant} className="shrink-0">
          {phaseBadge.label}
        </Badge>
      </div>

      <Tabs defaultValue={canUsePAS ? "internal" : "front"} className="min-h-0 flex-1 gap-0">
        <div className="border-b px-2.5 py-2">
          <TabsList aria-label="Board queues" className="grid w-full grid-cols-4">
            {QUEUE_BOARDS.map(([id, title]) => (
              <TabsTrigger key={id} value={id} className="relative px-1.5 text-xs">
                <span className="truncate">{title}</span>
                {id === "internal" && pasCount > 0 && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      active ? "bg-primary animate-pulse" : "bg-warning",
                    )}
                  />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {EXTERIOR_BOARDS.map(([id, label]) => {
          const totalSlides = boards[id].length;
          const currentPos = totalSlides > 0 ? (exteriorIndices[id] % totalSlides) + 1 : 0;
          return (
            <TabsContent key={id} value={id} className="min-h-0 overflow-y-auto p-2.5">
              <div className="flex flex-col gap-3">
                {totalSlides > 0 && (
                  <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-surface-sunken/45 p-2.5">
                    <RadialDonut
                      value={currentPos}
                      max={totalSlides}
                      size={50}
                      strokeWidth={5}
                      tone={running ? "primary" : "success"}
                      centerLabel={`${currentPos}/${totalSlides}`}
                      subLabel="Slide"
                      ariaLabel={`${label} slide ${currentPos} of ${totalSlides}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground">
                        {label} display loop
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {running
                          ? `Broadcasting slide ${currentPos} of ${totalSlides}`
                          : `${totalSlides} configured ${totalSlides === 1 ? "slide" : "slides"} ready`}
                      </p>
                    </div>
                  </div>
                )}

                <QueueSection title={`${label} timeline`} count={totalSlides}>
                  {totalSlides ? (
                    <ol className="flex flex-col rounded-xl border border-border/70 bg-surface-sunken/45 p-2.5">
                      {boards[id].map((_, offset) => {
                        const index = (exteriorIndices[id] + offset) % totalSlides;
                        return (
                          <SlideItem
                            key={index}
                            order={offset + 1}
                            slide={boards[id][index]}
                            index={index}
                            status={offset === 0 ? (running ? playbackLabel : "Next") : undefined}
                            active={offset === 0 && running}
                            isLast={offset === totalSlides - 1}
                          />
                        );
                      })}
                    </ol>
                  ) : (
                    <EmptyQueueState message={`No slides configured for ${label.toLowerCase()} board.`} />
                  )}
                </QueueSection>
              </div>
            </TabsContent>
          );
        })}

        <TabsContent value="internal" className="min-h-0 overflow-y-auto p-2.5">
          <div className="flex flex-col gap-3.5">
            {canUsePAS && readiness && (
              <ReadinessSection readiness={readiness} />
            )}

            {canUsePAS && (
              <QueueSection title="Announcement timeline" count={pasCount}>
                {active || queue.length ? (
                  <ol className="flex flex-col rounded-xl border border-border/70 bg-surface-sunken/45 p-2.5">
                    {active && (
                      <TimelineQueueItem
                        order={1}
                        title={stops[active.cue.stop]?.name ?? "Stop"}
                        stage={active.cue.stage}
                        status="Playing"
                        active
                        isLast={activeChainedSlides.length === 0 && queue.length === 0}
                        meta={
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                            {(stops[active.cue.stop]?.stages[active.cue.stage].entries.length ?? 0) > 1 && (
                              <span className="inline-flex items-center rounded-md border border-border/70 bg-surface-sunken px-1.5 py-0.5 font-mono uppercase text-muted-foreground">
                                {stops[active.cue.stop]?.stages[active.cue.stage].entries.map((e) => e.language).join(" → ")}
                              </span>
                            )}
                            {activeChainedSlides.length > 0 && (
                              <span className="inline-flex items-center rounded-md border border-info/40 bg-info-subtle px-1.5 py-0.5 font-medium text-info-subtle-foreground">
                                +{activeChainedSlides.length} chained
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface-sunken px-1.5 py-0.5 text-muted-foreground">
                              {stops[active.cue.stop]?.stages[active.cue.stage].clips.length ? (
                                <Volume2 aria-hidden="true" className="size-2.5" />
                              ) : (
                                <VolumeX aria-hidden="true" className="size-2.5" />
                              )}
                              Audio {active.audioDone ? "done" : "playing"}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface-sunken px-1.5 py-0.5 text-muted-foreground">
                              <Monitor aria-hidden="true" className="size-2.5" />
                              LED {active.ledDone ? "done" : "displaying"}
                            </span>
                          </div>
                        }
                      />
                    )}
                    {activeChainedSlides.map((slide, idx) => (
                      <TimelineQueueItem
                        key={`active-chained-${idx}`}
                        order={idx + 2}
                        title={simulationSlideText(slide) || `Chained slide ${idx + 1}`}
                        subtitle={`Chained ${SLIDE_LABELS[slide.type]?.toLowerCase() || "slogan"}`}
                        stage={active?.cue.stage}
                        status="Up next"
                        isLast={queue.length === 0 && idx === activeChainedSlides.length - 1}
                      />
                    ))}
                    {queue.map((cue, idx) => (
                      <TimelineQueueItem
                        key={cue.id}
                        order={(active ? 2 + activeChainedSlides.length : 1) + idx}
                        title={stops[cue.stop]?.name ?? "Stop"}
                        stage={cue.stage}
                        status="Queued"
                        isLast={idx === queue.length - 1}
                      />
                    ))}
                  </ol>
                ) : (
                  <EmptyQueueState message="Stop announcements will appear here as the bus approaches stops." />
                )}
              </QueueSection>
            )}

            {chainedSlides.length > 0 && (
              <QueueSection title="Chained to stops" count={chainedSlides.length}>
                <ol className="flex flex-col rounded-xl border border-border/70 bg-surface-sunken/45 p-2.5">
                  {chainedSlides.map((slide, index) => (
                    <TimelineQueueItem
                      key={index}
                      order={index + 1}
                      title={simulationSlideText(slide) || `Chained slide ${index + 1}`}
                      subtitle={SLIDE_LABELS[slide.type] || "Slogan"}
                      stage={slide.chainAfterStopStage ?? undefined}
                      status="High priority"
                      isLast={index === chainedSlides.length - 1}
                    />
                  ))}
                </ol>
              </QueueSection>
            )}

            <QueueSection title="Slide rotation" count={rotation.length}>
              {rotation.length ? (
                <ol className="flex flex-col rounded-xl border border-border/70 bg-surface-sunken/45 p-2.5">
                  {rotation.map(({ slide, index, offset }) => (
                    <SlideItem
                      key={index}
                      order={offset + 1}
                      slide={slide}
                      index={index}
                      status={offset === 0 ? (active ? "On hold" : running ? playbackLabel : "Next") : undefined}
                      active={offset === 0 && running && !active}
                      isLast={offset === rotation.length - 1}
                    />
                  ))}
                </ol>
              ) : (
                <EmptyQueueState message="No internal slides configured." />
              )}
            </QueueSection>

            {canUsePAS && (
              <div className="pt-0.5">
                {announcementLog}
              </div>
            )}

            {canUsePAS && tripMetrics && stops.length > 0 && (
              <div className="flex flex-col gap-2" aria-label="Trip progress and route timeline">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Trip progress
                  </h3>
                  <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
                    Stop {completedStops}/{totalStops}
                  </Badge>
                </div>

                <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-surface-sunken/45 p-2.5">
                  <div className="flex items-center gap-3">
                    <RadialDonut
                      value={tripMetrics.progressPercent}
                      max={100}
                      size={64}
                      strokeWidth={6}
                      tone={phase === "finished" ? "success" : "primary"}
                      centerLabel={`${tripMetrics.progressPercent}%`}
                      subLabel="Trip"
                      ariaLabel={`Trip progress ${tripMetrics.progressPercent}%`}
                    />

                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <RouteIcon aria-hidden="true" className="size-3.5 shrink-0 text-brand-text" />
                        <span className="font-mono tabular-nums">
                          {(tripMetrics.coveredMeters / 1000).toFixed(2)} / {(tripMetrics.totalMeters / 1000).toFixed(2)} km
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock aria-hidden="true" className="size-3" />
                          {tripMetrics.etaSeconds !== null
                            ? `ETA ~${formatNavDuration(tripMetrics.etaSeconds)}`
                            : phase === "finished"
                              ? "Arrived"
                              : "Ready"}
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
                        <div
                          className="h-full w-full origin-left rounded-full bg-primary"
                          style={{ transform: `scaleX(${tripMetrics.progressPercent / 100})` }}
                        />
                      </div>
                    </div>
                  </div>

                  {tripMetrics.activeRule && (
                    <div className="flex flex-col gap-1 rounded-lg border border-brand-border/60 bg-brand-subtle/30 p-2">
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="inline-flex items-center gap-1 font-semibold text-brand-subtle-foreground">
                          <Radio aria-hidden="true" className="size-3" />
                          Trigger rule ({tripMetrics.activeRule.label})
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-center text-[10px]">
                        <div className="rounded border border-info/30 bg-info-subtle/60 px-1 py-0.5 text-info-subtle-foreground">
                          <span className="block text-[9px] uppercase opacity-80">Next</span>
                          <span className="font-mono font-semibold tabular-nums">{tripMetrics.activeRule.next_m}m</span>
                        </div>
                        <div className="rounded border border-warning/30 bg-warning-subtle/60 px-1 py-0.5 text-warning-subtle-foreground">
                          <span className="block text-[9px] uppercase opacity-80">Arriving</span>
                          <span className="font-mono font-semibold tabular-nums">{tripMetrics.activeRule.arriving_m}m</span>
                        </div>
                        <div className="rounded border border-success/30 bg-success-subtle/60 px-1 py-0.5 text-success-subtle-foreground">
                          <span className="block text-[9px] uppercase opacity-80">Current</span>
                          <span className="font-mono font-semibold tabular-nums">{tripMetrics.activeRule.current_m}m</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <StopTimeline
                    stops={stops}
                    currentStop={state.stop}
                    phase={phase}
                    atStop={state.atStop}
                    legLengths={tripMetrics.legLengths}
                  />
                </div>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
