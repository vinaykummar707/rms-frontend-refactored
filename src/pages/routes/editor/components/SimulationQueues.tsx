import { ListOrdered, Monitor, Volume2, VolumeX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { KioskPasStage } from "@/features/busKiosk/utils/pasAudioPlayer";
import type { Simulation } from "@/shared/types/routeConfigV2";
import { cn } from "cn";
import { getChainedSlidesForStage, type TripState, internalRotation } from "../utils/routeSimulation";
import type { prepareSimulationStops } from "../utils/routeSimulationMedia";
import { simulationSlideText } from "./SimulationBoard";

export const EXTERIOR_BOARDS = [["front", "Front"], ["side", "Side"], ["rear", "Rear"]] as const;
const QUEUE_BOARDS = [...EXTERIOR_BOARDS, ["internal", "Internal"]] as const;
type ExteriorBoard = (typeof EXTERIOR_BOARDS)[number][0];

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

function QueueSection({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </h3>
        <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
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

function QueueItem({
  order,
  title,
  subtitle,
  stage,
  status,
  active,
  meta,
}: {
  order: number;
  title: string;
  subtitle?: string;
  stage?: KioskPasStage;
  status?: string;
  active?: boolean;
  meta?: React.ReactNode;
}) {
  const stageMeta = stage ? STAGE_BADGES[stage] : null;
  return (
    <li
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-2.5 py-2 transition-colors",
        active
          ? "border-brand-border bg-card shadow-2xs ring-1 ring-primary/20"
          : "border-border/75 bg-card/85 hover:border-border",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
          active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        )}
      >
        {order}
      </span>
      <div className="min-w-0 flex-1">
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
}: {
  order: number;
  slide: Simulation;
  index: number;
  status?: string;
  active?: boolean;
}) {
  return (
    <QueueItem
      order={order}
      title={simulationSlideText(slide) || `Slide ${index + 1}`}
      subtitle={SLIDE_LABELS[slide.type] || "Route info"}
      status={status}
      active={active}
    />
  );
}

export function SimulationQueues({
  boards,
  exteriorIndices,
  rotation,
  state,
  stops,
  canUsePAS,
  announcementLog,
}: {
  boards: Record<ExteriorBoard | "internal", Simulation[]>;
  exteriorIndices: Record<ExteriorBoard, number>;
  rotation: ReturnType<typeof internalRotation>;
  state: TripState;
  stops: ReturnType<typeof prepareSimulationStops>;
  canUsePAS: boolean;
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

  return (
    <section
      aria-label="Playback queues"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <ListOrdered aria-hidden="true" className="size-4 shrink-0 text-primary" />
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

        {EXTERIOR_BOARDS.map(([id, label]) => (
          <TabsContent key={id} value={id} className="min-h-0 overflow-y-auto p-2.5">
            <QueueSection title={`${label} slides`} count={boards[id].length}>
              {boards[id].length ? (
                <ol className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-surface-sunken/45 p-2">
                  {boards[id].map((_, offset) => {
                    const index = (exteriorIndices[id] + offset) % boards[id].length;
                    return (
                      <SlideItem
                        key={index}
                        order={offset + 1}
                        slide={boards[id][index]}
                        index={index}
                        status={offset === 0 ? (running ? playbackLabel : "Next") : undefined}
                        active={offset === 0 && running}
                      />
                    );
                  })}
                </ol>
              ) : (
                <EmptyQueueState message={`No slides configured for ${label.toLowerCase()} board.`} />
              )}
            </QueueSection>
          </TabsContent>
        ))}

        <TabsContent value="internal" className="min-h-0 overflow-y-auto p-2.5">
          <div className="flex flex-col gap-3.5">
            {canUsePAS && (
              <QueueSection title="Stop announcements" count={pasCount}>
                {active || queue.length ? (
                  <ol className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-surface-sunken/45 p-2">
                    {active && (
                      <QueueItem
                        order={1}
                        title={stops[active.cue.stop]?.name ?? "Stop"}
                        stage={active.cue.stage}
                        status="Playing"
                        active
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
                      <QueueItem
                        key={`active-chained-${idx}`}
                        order={idx + 2}
                        title={simulationSlideText(slide) || `Chained slide ${idx + 1}`}
                        subtitle={`Chained ${SLIDE_LABELS[slide.type]?.toLowerCase() || "slogan"}`}
                        stage={active?.cue.stage}
                        status="Up next"
                      />
                    ))}
                    {queue.map((cue, idx) => (
                      <QueueItem
                        key={cue.id}
                        order={(active ? 2 + activeChainedSlides.length : 1) + idx}
                        title={stops[cue.stop]?.name ?? "Stop"}
                        stage={cue.stage}
                        status="Queued"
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
                <ol className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-surface-sunken/45 p-2">
                  {chainedSlides.map((slide, index) => (
                    <QueueItem
                      key={index}
                      order={index + 1}
                      title={simulationSlideText(slide) || `Chained slide ${index + 1}`}
                      subtitle={SLIDE_LABELS[slide.type] || "Slogan"}
                      stage={slide.chainAfterStopStage ?? undefined}
                      status="High priority"
                    />
                  ))}
                </ol>
              </QueueSection>
            )}

            <QueueSection title="Slide rotation" count={rotation.length}>
              {rotation.length ? (
                <ol className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-surface-sunken/45 p-2">
                  {rotation.map(({ slide, index, offset }) => (
                    <SlideItem
                      key={index}
                      order={offset + 1}
                      slide={slide}
                      index={index}
                      status={offset === 0 ? (active ? "On hold" : running ? playbackLabel : "Next") : undefined}
                      active={offset === 0 && running && !active}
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
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
