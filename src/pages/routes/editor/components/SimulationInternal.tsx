import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Simulation } from "@/shared/types/routeConfigV2";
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
  stage,
  splitRoute,
  playing,
  sound,
  scale,
  onComplete,
}: {
  step: PlaybackStep;
  stage: ActiveCue["cue"]["stage"];
  splitRoute: boolean;
  playing: boolean;
  sound: boolean;
  scale: number;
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
      <p className="text-xs text-muted-foreground">
        {step.kind === "language" ? (
          <>
            Stop announcement · <span className="capitalize">{stage}</span>
            {" · "}
            <span className="uppercase">{step.language}</span>
            {step.totalSteps > 1 && ` (${step.stepNumber}/${step.totalSteps})`}
          </>
        ) : (
          <>
            Chained <span className="capitalize">{step.slideType}</span> · after{" "}
            <span className="capitalize">{stage}</span>
            {step.totalSteps > 1 && ` (${step.stepNumber}/${step.totalSteps})`}
          </>
        )}
        {" · "}
        {!sound || !step.clips.length ? "Text only" : audioDone ? "Audio complete" : "Audio playing"}
        {" · "}
        {ledDone ? "Display complete" : "Displaying"}
      </p>
    </div>
  );
}

function StopAnnouncement({ active, media, chainedSlides, splitRoute, playing, sound, scale, dispatch }: {
  active: ActiveCue;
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
      stage={active.cue.stage}
      splitRoute={splitRoute}
      playing={playing}
      sound={sound}
      scale={scale}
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
