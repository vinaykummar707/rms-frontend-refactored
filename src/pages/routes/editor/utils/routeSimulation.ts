import { resolvePasBucketForLegMeters, type PasAnnouncementDistancesConfig } from "@/features/routes/utils/pasAnnouncementDistances";
import type { KioskPasStage } from "@/features/busKiosk/utils/pasAudioPlayer";
import type { Simulation, TextConfig } from "@/shared/types/routeConfigV2";

export interface StopCue {
  id: string;
  stop: number;
  stage: KioskPasStage;
  leg: number;
  threshold: number;
  at: number;
  redundant?: boolean;
}

interface QueuedCue extends StopCue {
  crossed: number;
}

export type SimulationLogEntry = {
  kind: "Triggered" | "Playing" | "Finished" | "Skipped" | "Audio unavailable" | "Display unavailable" | "Jumped";
  stop: number;
  cue?: QueuedCue;
  played?: { leg: number; meters: number };
};

export function buildTripPlan(legMeters: readonly number[], config: PasAnnouncementDistancesConfig) {
  const buckets = legMeters.map((meters) => resolvePasBucketForLegMeters(config, meters));
  return legMeters.map((length, leg) => {
    const rule = buckets[leg];
    const current = (buckets[leg + 1] ?? rule).current_m;
    const arrivingAt = Math.max(0, length - rule.arriving_m);
    const currentAt = Math.max(arrivingAt, length - current);
    const cue = (stage: KioskPasStage, threshold: number, at: number, redundant = false): StopCue =>
      ({ id: `${leg + 1}:${stage}`, stage, stop: leg + 1, leg, threshold, at, redundant });
    return {
      length,
      cues: [
        cue("next", rule.next_m, Math.min(length, rule.next_m), rule.next_m >= Math.min(arrivingAt, currentAt)),
        cue("arriving", rule.arriving_m, arrivingAt),
        cue("current", current, currentAt),
      ].sort((a, b) => a.at - b.at),
    };
  });
}

type PlaybackMode = "trip" | "boards";
type Phase = "idle" | "playing" | "paused" | "finished";
type Command = { kind: "jump"; stop: number } | { kind: "restart" };
export const STOP_DWELL_MS = 10_000;
type ActiveCue = { cue: QueuedCue; key: string; audioDone: boolean; ledDone: boolean; fallbackMs?: number };

export interface TripState {
  mode: PlaybackMode;
  phase: Phase;
  stop: number;
  meters: number;
  dwellMs: number;
  atStop: boolean;
  elapsedMs: number;
  backgroundMs: number;
  internalPosition: number;
  internalStartedAt: number;
  active: ActiveCue | null;
  queue: QueuedCue[];
  seen: ReadonlySet<string>;
  log: SimulationLogEntry[];
  cueSequence: number;
  run: number;
}

export type TripAction =
  | { type: "start"; mode: PlaybackMode }
  | { type: "pause" | "resume" }
  | { type: "tick"; ms: number; speed: number; scale: number; plan: ReturnType<typeof buildTripPlan> }
  | { type: "audio" | "led" | "missing-audio" | "missing-led"; id: string }
  | { type: "command"; command: Command }
  | { type: "trigger-manual"; stage: KioskPasStage; stop: number }
  | { type: "advance-internal"; run: number; position: number };

export const initialTripState: TripState = {
  mode: "boards", phase: "idle", stop: 0, meters: 0, dwellMs: 0, atStop: true,
  elapsedMs: 0, backgroundMs: 0, internalPosition: 0, internalStartedAt: 0, active: null, queue: [], seen: new Set(),
  log: [], cueSequence: 0, run: 0,
};

function startQueued(state: TripState): TripState {
  const cue = state.queue[0];
  if (!cue || state.active || (state.phase !== "playing" && state.phase !== "finished")) return state;
  return {
    ...state,
    queue: state.queue.slice(1),
    cueSequence: state.cueSequence + 1,
    active: { cue, key: `${cue.id}:${state.cueSequence}`, audioDone: false, ledDone: false },
    log: [...state.log, {
      kind: "Playing", stop: cue.stop, cue,
      played: state.atStop && state.stop > 0 && state.meters > 0
        ? { leg: state.stop - 1, meters: state.meters }
        : { leg: state.stop, meters: state.meters },
    }],
  };
}

function enqueue(state: TripState, cue: StopCue, crossed: number): TripState {
  if (state.seen.has(cue.id)) return state;
  const entry = { ...cue, crossed };
  const superseded = !cue.redundant && (cue.stage === "arriving" || cue.stage === "current")
    ? state.queue.filter((queued) => queued.stage === "next" && queued.stop === cue.stop)
    : [];
  return {
    ...state,
    seen: new Set([...state.seen, cue.id]),
    queue: [
      ...state.queue.filter((queued) => !superseded.includes(queued)),
      ...cue.redundant ? [] : [entry],
    ],
    log: [
      ...state.log,
      ...superseded.map((queued): SimulationLogEntry => ({ kind: "Skipped", stop: queued.stop, cue: queued })),
      { kind: cue.redundant ? "Skipped" : "Triggered", stop: cue.stop, cue: entry },
    ],
  };
}

function currentAtStop(state: TripState, stop: number) {
  return enqueue(state, { id: `${stop}:current`, stage: "current", stop, leg: stop, threshold: 0, at: 0 }, 0);
}

function startRun(state: TripState, mode: PlaybackMode): TripState {
  const next: TripState = {
    ...initialTripState,
    active: state.active,
    cueSequence: state.cueSequence,
    log: state.active ? state.log.filter((entry) => entry.cue === state.active?.cue) : [],
    run: state.run + 1,
    phase: "playing",
    mode,
  };
  return mode === "trip" ? startQueued(currentAtStop(next, 0)) : next;
}

function applyCommand(state: TripState, command: Command): TripState {
  if (command.kind === "restart") return startRun(state, state.mode);
  const { stop } = command;
  const next: TripState = {
    ...state, stop, phase: state.phase === "finished" ? "playing" : state.phase, meters: 0,
    dwellMs: 0, atStop: true, queue: [], seen: new Set(),
    log: [...state.log, { kind: "Jumped", stop }],
  };
  return startQueued(currentAtStop(next, stop));
}

function releaseCue(state: TripState): TripState {
  if (!state.active?.audioDone || !state.active.ledDone) return state;
  const { cue } = state.active;
  const next: TripState = {
    ...state, active: null, log: [...state.log, { kind: "Finished", stop: cue.stop, cue }],
  };
  return startQueued(next);
}

export function tripReducer(state: TripState, action: TripAction): TripState {
  switch (action.type) {
    case "start": return startRun(state, action.mode);
    case "pause": return { ...state, phase: "paused" };
    case "resume": return startQueued({ ...state, phase: "playing" });
    case "command": return applyCommand(state, action.command);
    case "trigger-manual": {
      const cue: QueuedCue = {
        id: `manual:${action.stop}:${action.stage}:${state.cueSequence}`,
        stage: action.stage,
        stop: action.stop,
        leg: Math.max(0, action.stop - 1),
        threshold: 0,
        at: state.meters,
        crossed: state.meters,
      };
      const base: TripState = state.phase === "idle"
        ? {
            ...initialTripState,
            run: state.run + 1,
            mode: "trip",
            phase: "playing",
            stop: action.stop,
            atStop: action.stage === "current",
          }
        : {
            ...state,
            phase: state.phase === "paused" || state.phase === "finished" ? "playing" : state.phase,
          };
      return startQueued({
        ...base,
        queue: [...base.queue, cue],
        log: [...base.log, { kind: "Triggered", stop: action.stop, cue }],
      });
    }
    case "advance-internal":
      if (state.phase !== "playing" || state.active || state.run !== action.run || state.internalPosition !== action.position) return state;
      return { ...state, internalPosition: state.internalPosition + 1, internalStartedAt: state.backgroundMs };
    case "audio":
    case "led":
    case "missing-audio":
    case "missing-led": {
      if (state.active?.key !== action.id) return state;
      const { cue } = state.active;
      const active: ActiveCue = { ...state.active };
      if (action.type === "audio") active.audioDone = true;
      if (action.type === "led") active.ledDone = true;
      if (action.type === "missing-led") active.fallbackMs ??= 0;
      const kind = action.type === "missing-led" ? "Display unavailable" : action.type === "missing-audio" ? "Audio unavailable" : null;
      return releaseCue({ ...state, active, log: kind ? [...state.log, { kind, stop: cue.stop, cue }] : state.log });
    }
    case "tick": {
      let next = state;
      if (state.active?.fallbackMs !== undefined && !state.active.ledDone) {
        const fallbackMs = state.active.fallbackMs + action.ms;
        next = releaseCue({ ...next, active: { ...state.active, fallbackMs, ledDone: fallbackMs >= 2500 } });
      }
      if (next.phase !== "playing") return next;
      next = {
        ...next,
        elapsedMs: next.elapsedMs + action.ms,
        backgroundMs: next.backgroundMs + (state.active ? 0 : action.ms),
      };
      if (next.mode === "boards") return next;
      if (next.atStop) {
        const dwellMs = Math.min(STOP_DWELL_MS, next.dwellMs + action.ms);
        next = { ...next, dwellMs };
        const hasPendingCurrent = next.active?.cue.stage === "current" || next.queue.some((cue) => cue.stage === "current");
        if (dwellMs < STOP_DWELL_MS || hasPendingCurrent) return next;
        if (next.stop >= action.plan.length) return { ...next, phase: "finished" };
        return action.speed > 0
          ? { ...next, atStop: false, meters: 0, dwellMs: 0 }
          : next;
      }
      const leg = action.plan[next.stop];
      if (!leg || action.speed <= 0) return next;
      const meters = Math.min(leg.length, next.meters + action.speed * action.ms * action.scale / 3600);
      next = { ...next, meters };
      for (const cue of leg.cues) {
        if (cue.at <= meters) {
          next = enqueue(next, cue, meters);
        }
      }
      if (meters >= leg.length) next = { ...next, stop: next.stop + 1, atStop: true };
      return startQueued(next);
    }
  }
}

export function slideDurationMs(slide: Simulation): number {
  const legacy = slide as Simulation & { displayTime?: number; duration?: number; time?: number };
  const explicit = legacy.displayTime || legacy.duration || legacy.time;
  if (typeof explicit === "number" && Number.isFinite(explicit) && explicit > 0) return explicit >= 100 ? explicit : explicit * 1000;
  const texts = slide.texts as Partial<Record<"text" | "upperHalfText", TextConfig>>;
  const text = texts.text || texts.upperHalfText;
  return text?.scrollType && text.scrollType !== "Fixed"
    ? Math.max(2500, 7500 - (Number(text.scrollSpeed) || 4) * 500)
    : 3500;
}

export function timedSlide(slides: readonly Simulation[], elapsedMs: number) {
  if (!slides.length) return null;
  const durations = slides.map(slideDurationMs);
  let remaining = elapsedMs % durations.reduce((sum, duration) => sum + duration, 0);
  const index = durations.findIndex((duration) => {
    if (remaining < duration) return true;
    remaining -= duration;
    return false;
  });
  return { slide: slides[index], index };
}

function normalizeChainedStage(stage: Simulation["chainAfterStopStage"]): KioskPasStage | null {
  const value = typeof stage === "string" ? stage.trim().toLowerCase() : "";
  if (value === "current" || value === "next" || value === "arriving") return value;
  return null;
}

export function getChainedSlidesForStage(
  slides: readonly Simulation[],
  stage: KioskPasStage,
): Simulation[] {
  return slides.filter((slide) => {
    const type = (slide.type || "route").trim().toLowerCase();
    return type !== "route" && type !== "stop" && normalizeChainedStage(slide.chainAfterStopStage) === stage;
  });
}

export function groupInternalSlides(slides: readonly Simulation[]) {
  const indexed = slides
    .map((slide, index) => ({ slide, index }))
    .filter(({ slide }) => {
      const type = (slide.type || "route").trim().toLowerCase();
      return type === "route" || normalizeChainedStage(slide.chainAfterStopStage) === null;
    });
  return ["route", "special message", "slogan"].map(type =>
    indexed.filter(({ slide }) => (slide.type || "route") === type),
  ).filter(group => group.length > 0);
}

export function internalRotation(groups: ReturnType<typeof groupInternalSlides>, position: number) {
  const count = groups.length;
  return groups.flatMap((group, index) => {
    const offset = (index - position % count + count) % count;
    const cycle = Math.floor((position + offset) / count);
    return group.map((_, slot) => ({
      ...group[(cycle + slot) % group.length],
      offset: offset + slot * count,
    }));
  }).sort((a, b) => a.offset - b.offset);
}
