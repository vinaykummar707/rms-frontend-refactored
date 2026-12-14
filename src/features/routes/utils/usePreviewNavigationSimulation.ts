import { useCallback, useEffect, useMemo, useState } from "react";
import type { RoadRoute } from "../services/roadRoutingService";
import { measureJourneyLeg } from "./journeyGeometry";
import type { JourneyStop } from "./journeyStops";

const DEFAULT_PREVIEW_SPEED_KMH = 40;

export interface PreviewSimulationControls {
  isPlaying: boolean;
  isFinished: boolean;
  currentStopIndex: number;
  segmentProgress: number;
  speedKmh: number;
  timeScale: number;
  play: () => void;
  pause: () => void;
  reset: () => void;
  setTimeScale: (scale: number) => void;
  jumpToStop: (stopIndex: number) => void;
}

/**
 * Self-contained simulated drive controller for Route Preview when no external
 * liveBus telemetry is supplied (e.g. inside the Route Editor's Journey Flow).
 */
export function usePreviewNavigationSimulation(params: {
  enabled: boolean;
  stops: readonly JourneyStop[];
  legs: Array<number | null>;
  legLines: RoadRoute["lines"][];
}): PreviewSimulationControls {
  const { enabled, stops, legs, legLines } = params;
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [currentStopIndex, setCurrentStopIndex] = useState(0);
  const [segmentProgress, setSegmentProgress] = useState(0);
  const [timeScale, setTimeScale] = useState(4);

  const legMetersList = useMemo(() => {
    return stops.map((_, idx) => {
      if (idx === 0) return 0;
      const apiDist = legs[idx];
      if (typeof apiDist === "number" && apiDist > 0) return apiDist;
      const lines = legLines[idx];
      if (lines?.length) {
        const measured = measureJourneyLeg(lines).meters;
        if (measured > 0) return measured;
      }
      return 1500;
    });
  }, [legLines, legs, stops]);

  const reset = useCallback(() => {
    setIsPlaying(false);
    setIsFinished(false);
    setCurrentStopIndex(0);
    setSegmentProgress(0);
  }, []);

  const effectiveStopIndex = Math.min(currentStopIndex, Math.max(0, stops.length - 2));

  useEffect(() => {
    if (!enabled || !isPlaying || isFinished || stops.length < 2) return;

    let previous = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - previous) / 1000));
      previous = now;

      if (dtSec > 0) {
        setSegmentProgress((prev) => {
          const legIdx = Math.min(effectiveStopIndex + 1, stops.length - 1);
          const legMeters = Math.max(200, legMetersList[legIdx] ?? 1500);
          const metersMoved = ((DEFAULT_PREVIEW_SPEED_KMH * 1000) / 3600) * dtSec * timeScale;
          const next = prev + metersMoved / legMeters;

          if (next >= 1) {
            if (effectiveStopIndex + 1 >= stops.length - 1) {
              setIsFinished(true);
              setIsPlaying(false);
              return 1;
            }
            setCurrentStopIndex(effectiveStopIndex + 1);
            return 0;
          }
          return next;
        });
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [effectiveStopIndex, enabled, isFinished, isPlaying, legMetersList, stops.length, timeScale]);

  const play = useCallback(() => {
    if (stops.length < 2) return;
    if (isFinished) {
      setIsFinished(false);
      setCurrentStopIndex(0);
      setSegmentProgress(0);
    }
    setIsPlaying(true);
  }, [isFinished, stops.length]);

  const pause = useCallback(() => setIsPlaying(false), []);

  const jumpToStop = useCallback((stopIndex: number) => {
    if (stops.length < 2) return;
    const clamped = Math.max(0, Math.min(stops.length - 1, stopIndex));
    setSegmentProgress(0);
    if (clamped >= stops.length - 1) {
      setCurrentStopIndex(Math.max(0, stops.length - 2));
      setIsFinished(true);
      setIsPlaying(false);
    } else {
      setCurrentStopIndex(clamped);
      setIsFinished(false);
    }
  }, [stops.length]);

  return {
    isPlaying: enabled && isPlaying,
    isFinished,
    currentStopIndex: effectiveStopIndex,
    segmentProgress,
    speedKmh: enabled && isPlaying && !isFinished ? DEFAULT_PREVIEW_SPEED_KMH : 0,
    timeScale,
    play,
    pause,
    reset,
    setTimeScale,
    jumpToStop,
  };
}
