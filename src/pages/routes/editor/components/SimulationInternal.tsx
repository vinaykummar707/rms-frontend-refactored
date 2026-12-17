import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Simulation } from "@/shared/types/routeConfigV2";
import { cn } from "cn";
import { getChainedSlidesForStage, slideDurationMs, type TripAction, type TripState } from "../utils/routeSimulation";
import type { prepareSimulationStops, StageAnnouncementMedia } from "../utils/routeSimulationMedia";
import { useSimulationAudio } from "../utils/useSimulationAudio";
import { SimulationBoard, simulationSlideText } from "./SimulationBoard";

type ActiveCue = NonNullable<TripState["active"]>;
const NO_AUDIO: readonly string[] = [];

type PlaybackStep =
  | {
      kind: "language";
      key: string;
      language: string;
      text: string;
      slide: Simulation;
      clips: readonly string[];
      stepNumber: number;
      totalSteps: number;
    }
  | {
      kind: "chained";
      key: string;
      slideType: string;
      text: string;
      slide: Simulation;
      clips: readonly string[];
      stepNumber: number;
      totalSteps: number;
    };

function AnnouncementStepPlayer({
  step,
  stopName,
  stage,
  splitRoute,
  playing,
  sound,
  scale,
  totalChainSteps,
  chainStepIndex,
  onComplete,
}: {
  step: PlaybackStep;
  stopName: string;
  stage: ActiveCue["cue"]["stage"];
  splitRoute: boolean;
  playing: boolean;
  sound: boolean;
  scale: number;
  totalChainSteps: number;
  chainStepIndex: number;
  onComplete: (result: { audioUnavailable: boolean; ledUnavailable: boolean }) => void;
}) {
  const [audioDone, setAudioDone] = useState(false);
  const [ledDone, setLedDone] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [audioUnavailable, setAudioUnavailable] = useState(false);
  const [ledUnavailable, setLedUnavailable] = useState(false);
  const fallbackRemainingRef = useRef(Math.round(2500 / Math.min(4, Math.max(1, scale))));
  const doneRef = useRef(false);

  const handleAudioComplete = useCallback(() => setAudioDone(true), []);
  const handleAudioUnavailable = useCallback(() => setAudioUnavailable(true), []);
  const handleVisualComplete = useCallback(() => setLedDone(true), []);
  const handleVisualUnavailable = useCallback(() => {
    setLedUnavailable(true);
    setFallback(true);
  }, []);

  useSimulationAudio(
    sound ? step.clips : NO_AUDIO,
    playing,
    handleAudioComplete,
    handleAudioUnavailable,
    Math.min(2.5, Math.max(1, scale)),
  );

  useEffect(() => {
    if (!fallback || ledDone || !playing) return;
    const startedAt = performance.now();
    const timer = window.setTimeout(() => {
      fallbackRemainingRef.current = 0;
      setLedDone(true);
    }, Math.max(0, fallbackRemainingRef.current));
    return () => {
      window.clearTimeout(timer);
      fallbackRemainingRef.current = Math.max(0, fallbackRemainingRef.current - (performance.now() - startedAt));
    };
  }, [fallback, ledDone, playing]);

  useEffect(() => {
    if (!audioDone || !ledDone || doneRef.current) return;
    doneRef.current = true;
    onComplete({ audioUnavailable, ledUnavailable });
  }, [audioDone, audioUnavailable, ledDone, ledUnavailable, onComplete]);

  const isAudioPlaying = sound && step.clips.length > 0 && !audioDone && playing;
  const stageBadgeVariant =
    stage === "current" ? "success" : stage === "arriving" ? "warning" : "info";

  return (
    <div className="flex flex-col gap-2">
      {!fallback ? (
        <SimulationBoard
          slide={step.slide}
          splitRoute={step.kind === "chained" ? splitRoute : false}
          paused={!playing}
          scale={scale}
          onVisualComplete={handleVisualComplete}
          onVisualUnavailable={handleVisualUnavailable}
        />
      ) : (
        <p className="rounded-lg border bg-surface-tinted px-3 py-2 text-sm font-medium">{step.text || "Chained message"}</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-border/70 bg-brand-subtle/60 px-2.5 py-1.5 text-xs text-brand-subtle-foreground">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Badge variant={stageBadgeVariant} className="h-4 px-1.5 text-[10px] capitalize">
            {stage}
          </Badge>
          <span className="truncate font-semibold text-foreground">{stopName}</span>
          <span className="text-muted-foreground">·</span>
          {step.kind === "language" ? (
            <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px] uppercase">
              {step.language}
            </Badge>
          ) : (
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px] capitalize">
              Chained {step.slideType}
            </Badge>
          )}
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {chainStepIndex + 1}/{totalChainSteps}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {totalChainSteps > 1 && (
            <div className="flex items-center gap-1" aria-hidden="true">
              {Array.from({ length: totalChainSteps }, (_, idx) => (
                <span
                  key={idx}
                  className={cn(
                    "size-1.5 rounded-full transition-colors",
                    idx === chainStepIndex
                      ? "bg-primary"
                      : idx < chainStepIndex
                        ? "bg-success"
                        : "bg-border",
                  )}
                />
              ))}
            </div>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] font-medium">
            {isAudioPlaying && (
              <Volume2 aria-hidden="true" className="size-3 animate-pulse text-brand-text" />
            )}
            {!sound || !step.clips.length
              ? "Text only"
              : audioDone
                ? "Audio done"
                : "Playing audio…"}
            {" · "}
            {ledDone ? "LED done" : "LED active"}
          </span>
        </div>
      </div>
    </div>
  );
}

function StopAnnouncement({ active, stopName, media, chainedSlides, splitRoute, playing, sound, scale, dispatch }: {
  active: ActiveCue;
  stopName: string;
  media: StageAnnouncementMedia;
  chainedSlides: readonly Simulation[];
  splitRoute: boolean;
  playing: boolean;
  sound: boolean;
  scale: number;
  dispatch: (action: TripAction) => void;
}) {
  const id = active.key;
  const steps = useMemo<PlaybackStep[]>(() => [
    ...media.entries.map((entry, idx): PlaybackStep => ({
      kind: "language",
      key: `${id}:lang:${idx}:${entry.language}`,
      language: entry.language,
      text: entry.text,
      slide: entry.slide,
      clips: entry.clips,
      stepNumber: idx + 1,
      totalSteps: media.entries.length,
    })),
    ...chainedSlides.map((slide, idx): PlaybackStep => ({
      kind: "chained",
      key: `${id}:chained:${idx}`,
      slideType: slide.type || "slogan",
      text: simulationSlideText(slide),
      slide,
      clips: slide.audioFileUrl ? [slide.audioFileUrl] : NO_AUDIO,
      stepNumber: idx + 1,
      totalSteps: chainedSlides.length,
    })),
  ], [chainedSlides, id, media.entries]);

  const [stepIndex, setStepIndex] = useState(0);
  const hadAudioUnavailableRef = useRef(false);
  const finishedRef = useRef(false);

  const handleStepComplete = useCallback(
    ({ audioUnavailable }: { audioUnavailable: boolean; ledUnavailable: boolean }) => {
      if (audioUnavailable) hadAudioUnavailableRef.current = true;
      if (stepIndex + 1 < steps.length) {
        setStepIndex((prev) => prev + 1);
        return;
      }
      if (finishedRef.current) return;
      finishedRef.current = true;
      if (hadAudioUnavailableRef.current) dispatch({ type: "missing-audio", id });
      dispatch({ type: "audio", id });
      dispatch({ type: "led", id });
    },
    [dispatch, id, stepIndex, steps.length],
  );

  useEffect(() => {
    if (steps.length > 0 || finishedRef.current) return;
    finishedRef.current = true;
    dispatch({ type: "missing-audio", id });
    dispatch({ type: "led", id });
  }, [dispatch, id, steps.length]);

  const currentStep = steps[stepIndex];
  if (!currentStep) return null;

  return (
    <AnnouncementStepPlayer
      key={currentStep.key}
      step={currentStep}
      stopName={stopName}
      stage={active.cue.stage}
      splitRoute={splitRoute}
      playing={playing}
      sound={sound}
      scale={scale}
      totalChainSteps={steps.length}
      chainStepIndex={stepIndex}
      onComplete={handleStepComplete}
    />
  );
}

function BackgroundSlide({ slide, splitRoute, playing, sound, hidden, elapsedMs, advance }: {
  slide?: Simulation;
  splitRoute: boolean;
  playing: boolean;
  sound: boolean;
  hidden: boolean;
  elapsedMs: number;
  advance: () => void;
}) {
  const url = slide?.audioFileUrl;
  const clips = useMemo(() => sound && url ? [url] : NO_AUDIO, [sound, url]);
  const [completedClips, setCompletedClips] = useState<readonly string[] | null>(null);
  const audioDone = !clips.length || completedClips === clips;
  useSimulationAudio(clips, playing, () => setCompletedClips(clips));
  useEffect(() => {
    if (!playing || !slide || elapsedMs < slideDurationMs(slide) || !audioDone) return;
    const timer = window.setTimeout(advance, 0);
    return () => window.clearTimeout(timer);
  }, [advance, audioDone, elapsedMs, playing, slide]);

  return <SimulationBoard slide={slide} splitRoute={splitRoute} paused={!playing} hidden={hidden} />;
}

export function SimulationInternal({
  slide,
  internalSlides = [],
  stops,
  state,
  splitRoute,
  sound,
  scale = 1,
  dispatch,
}: {
  slide?: Simulation;
  internalSlides?: readonly Simulation[];
  stops: ReturnType<typeof prepareSimulationStops>;
  state: TripState;
  splitRoute: boolean;
  sound: boolean;
  scale?: number;
  dispatch: (action: TripAction) => void;
}) {
  const active = state.active;
  const media = active && stops[active.cue.stop]?.stages[active.cue.stage];
  const chainedSlides = useMemo(
    () => (active ? getChainedSlidesForStage(internalSlides, active.cue.stage) : []),
    [active, internalSlides],
  );
  const { run, internalPosition } = state;
  const playing = state.phase === "playing";
  const advance = useCallback(() => {
    dispatch({ type: "advance-internal", run, position: internalPosition });
  }, [dispatch, internalPosition, run]);

  useEffect(() => {
    if (!active || media) return;
    dispatch({ type: "missing-audio", id: active.key });
    dispatch({ type: "missing-led", id: active.key });
  }, [active, dispatch, media]);

  return (
    <>
      <BackgroundSlide
        key={`${run}:${internalPosition}`}
        slide={slide}
        splitRoute={splitRoute}
        playing={playing && !active}
        sound={sound}
        hidden={Boolean(active)}
        elapsedMs={state.backgroundMs - state.internalStartedAt}
        advance={advance}
      />
      {active && media && (
        <StopAnnouncement
          key={active.key}
          active={active}
          stopName={stops[active.cue.stop]?.name || `Stop ${active.cue.stop + 1}`}
          media={media}
          chainedSlides={chainedSlides}
          splitRoute={splitRoute}
          playing={playing}
          sound={sound}
          scale={scale}
          dispatch={dispatch}
        />
      )}
    </>
  );
}
