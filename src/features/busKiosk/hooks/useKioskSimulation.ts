import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
  resolvePasBucketForLegMeters,
  type PasAnnouncementDistancesConfig,
} from "@/features/routes/utils/pasAnnouncementDistances";
import type { IRouteStageAudioRecord } from "@/shared/types/routeConfigV2";
import type { IStageAudio } from "@/shared/types/stageAudio";
import type {
  KioskParsedRoute,
  KioskStopPoint,
  KioskStopStatus,
} from "../types/kiosk.types";
import {
  playKioskChainedAnnouncement,
  resolveKioskStageAudioUrl,
  type KioskPasStage,
} from "../utils/pasAudioPlayer";

export interface UseKioskSimulationOptions {
  parsedRoute: KioskParsedRoute | null;
  routeStageAudios?: IRouteStageAudioRecord[];
  dbStageAudios?: IStageAudio[];
  language?: string;
  roadLegMeters?: Array<number | null>;
  announcementDistances?: PasAnnouncementDistancesConfig;
}

export interface KioskSimulationState {
  isPlaying: boolean;
  speedKmh: number;
  timeScale: number;
  currentSegmentIndex: number;
  segmentProgress: number;
  isAtStop: boolean;
  isFinished: boolean;
  isPasSpeaking: boolean;
  pasMuted: boolean;
  lastAnnouncementText: string | null;
  currentStop: KioskStopPoint | null;
  nextStop: KioskStopPoint | null;
  kmToNextStop: number;
  etaMinutesToNextStop: number | null;
  totalRemainingKm: number;
  totalDistanceKm: number;
  routeProgressPercent: number;
  stopStatuses: KioskStopStatus[];
}

export function computeKioskStopStatuses(params: {
  stopsCount: number;
  currentSegmentIndex: number;
  isAtStop: boolean;
  isFinished: boolean;
  kmToNextStop: number;
  arrivingThresholdKm?: number;
}): KioskStopStatus[] {
  const {
    stopsCount,
    currentSegmentIndex,
    isAtStop,
    isFinished,
    kmToNextStop,
    arrivingThresholdKm = 0.35,
  } = params;
  if (stopsCount === 0) return [];

  return Array.from({ length: stopsCount }, (_, idx) => {
    if (isFinished) {
      return idx === stopsCount - 1 ? "current" : "passed";
    }
    if (isAtStop) {
      if (idx < currentSegmentIndex) return "passed";
      if (idx === currentSegmentIndex) return "current";
      if (idx === currentSegmentIndex + 1) return "next";
      return "upcoming";
    }
    if (idx <= currentSegmentIndex) return "passed";
    if (idx === currentSegmentIndex + 1) {
      return kmToNextStop <= arrivingThresholdKm ? "arriving" : "next";
    }
    return "upcoming";
  });
}

export function useKioskSimulation({
  parsedRoute,
  routeStageAudios = [],
  dbStageAudios = [],
  language = "en",
  roadLegMeters,
  announcementDistances = DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
}: UseKioskSimulationOptions) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedKmh, setSpeedKmh] = useState(45);
  const [timeScale, setTimeScale] = useState(20);
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState(0);
  const [segmentProgress, setSegmentProgress] = useState(0);
  const [isAtStop, setIsAtStop] = useState(true);
  const [isFinished, setIsFinished] = useState(false);
  const [pasMuted, setPasMuted] = useState(false);
  const [isPasSpeaking, setIsPasSpeaking] = useState(false);
  const [lastAnnouncementText, setLastAnnouncementText] = useState<string | null>(
    null
  );

  const pasAudioRef = useRef<HTMLAudioElement | null>(null);
  const triggeredAnnouncementsRef = useRef<Set<string>>(new Set());
  const dwellTimerRef = useRef<number>(0);

  const { stops, totalDistanceKm: effectiveTotalDistanceKm } = useMemo(() => {
    const rawStops = parsedRoute?.stops || [];
    if (rawStops.length === 0) return { stops: rawStops, totalDistanceKm: 0 };
    if (!roadLegMeters?.length) {
      return {
        stops: rawStops,
        totalDistanceKm: parsedRoute?.totalDistanceKm || 0,
      };
    }
    let cumulative = 0;
    const adjusted = rawStops.map((stop, idx) => {
      if (idx === 0) return stop;
      const roadMeters = roadLegMeters[idx];
      const segKm = typeof roadMeters === "number" && roadMeters > 0
        ? Math.round((roadMeters / 1000) * 100) / 100
        : stop.segmentDistanceKm;
      cumulative = Math.round((cumulative + segKm) * 100) / 100;
      return {
        ...stop,
        segmentDistanceKm: segKm,
        cumulativeDistanceKm: cumulative,
      };
    });
    return { stops: adjusted, totalDistanceKm: cumulative };
  }, [parsedRoute?.stops, parsedRoute?.totalDistanceKm, roadLegMeters]);

  const stopPasAudio = useCallback(() => {
    if (pasAudioRef.current) {
      pasAudioRef.current.pause();
      pasAudioRef.current.currentTime = 0;
    }
    setIsPasSpeaking(false);
  }, []);

  const triggerPasAnnouncement = useCallback(
    (stage: KioskPasStage, stop: KioskStopPoint | undefined) => {
      if (!stop) return;
      const key = `${stage}:${stop.id}:${stop.order}`;
      if (triggeredAnnouncementsRef.current.has(key)) return;
      triggeredAnnouncementsRef.current.add(key);

      const labelMap: Record<KioskPasStage, string> = {
        current: `Current Stop: ${stop.name}`,
        arriving: `Arriving at: ${stop.name}`,
        next: `Next Stop: ${stop.name}`,
      };
      setLastAnnouncementText(labelMap[stage]);

      if (pasMuted) return;

      if (!pasAudioRef.current) {
        pasAudioRef.current = new Audio();
      }
      const stageUrl = resolveKioskStageAudioUrl(
        stage,
        language,
        routeStageAudios,
        dbStageAudios
      );
      playKioskChainedAnnouncement(
        pasAudioRef.current,
        stageUrl,
        stop.audioFileUrl,
        {
          onStart: () => setIsPasSpeaking(true),
          onEnd: () => setIsPasSpeaking(false),
        }
      );
    },
    [pasMuted, language, routeStageAudios, dbStageAudios]
  );

  const reset = useCallback(() => {
    setIsPlaying(false);
    setCurrentSegmentIndex(0);
    setSegmentProgress(0);
    setIsAtStop(true);
    setIsFinished(false);
    dwellTimerRef.current = 0;
    triggeredAnnouncementsRef.current.clear();
    setLastAnnouncementText(null);
    stopPasAudio();
  }, [stopPasAudio]);

  // Reset simulation when route changes
  useEffect(() => {
    reset();
  }, [parsedRoute?.routeId, reset]);

  useEffect(() => {
    return () => {
      if (pasAudioRef.current) {
        pasAudioRef.current.pause();
        pasAudioRef.current.removeAttribute("src");
      }
    };
  }, []);

  const jumpToStop = useCallback(
    (stopIndex: number) => {
      if (stops.length === 0) return;
      const clamped = Math.max(0, Math.min(stops.length - 1, stopIndex));
      triggeredAnnouncementsRef.current.clear();
      dwellTimerRef.current = 0;
      setSegmentProgress(0);
      setIsAtStop(true);
      if (clamped >= stops.length - 1) {
        setCurrentSegmentIndex(Math.max(0, stops.length - 2));
        setIsFinished(true);
        setIsPlaying(false);
      } else {
        setCurrentSegmentIndex(clamped);
        setIsFinished(false);
      }
      triggerPasAnnouncement("current", stops[clamped]);
    },
    [stops, triggerPasAnnouncement]
  );

  // Simulation tick loop (100ms)
  useEffect(() => {
    if (!isPlaying || stops.length < 2 || isFinished) return;

    const intervalMs = 100;
    const timer = window.setInterval(() => {
      if (isAtStop) {
        const activeStop = stops[currentSegmentIndex];
        triggerPasAnnouncement("current", activeStop);
        dwellTimerRef.current += intervalMs;
        if (dwellTimerRef.current >= 2200) {
          dwellTimerRef.current = 0;
          setIsAtStop(false);
          const upcoming = stops[currentSegmentIndex + 1];
          const upcomingMeters = Math.max(200, (upcoming?.segmentDistanceKm || 2.5) * 1000);
          const legBucket = resolvePasBucketForLegMeters(announcementDistances, upcomingMeters);
          if (legBucket.next_m <= 0 && upcomingMeters > legBucket.arriving_m) {
            triggerPasAnnouncement("next", upcoming);
          }
        }
        return;
      }

      if (speedKmh <= 0) return;

      const nextStopObj = stops[currentSegmentIndex + 1];
      const segKm = Math.max(0.2, nextStopObj?.segmentDistanceKm || 2.5);
      const legMeters = segKm * 1000;
      const bucket = resolvePasBucketForLegMeters(announcementDistances, legMeters);
      const afterNextObj = stops[currentSegmentIndex + 2];
      const nextBucket = afterNextObj
        ? resolvePasBucketForLegMeters(announcementDistances, Math.max(200, (afterNextObj.segmentDistanceKm || 2.5) * 1000))
        : bucket;
      const arrivingAtM = Math.max(0, legMeters - bucket.arriving_m);
      const currentAtM = Math.max(arrivingAtM, legMeters - nextBucket.current_m);

      const kmMoved = (speedKmh / 3600) * (intervalMs / 1000) * timeScale;
      const progressDelta = kmMoved / segKm;

      setSegmentProgress((prev) => {
        const nextVal = prev + progressDelta;
        const traveledMeters = nextVal * legMeters;

        if (
          nextVal < 1 &&
          traveledMeters >= bucket.next_m &&
          bucket.next_m < Math.min(arrivingAtM, currentAtM) &&
          traveledMeters < arrivingAtM
        ) {
          triggerPasAnnouncement("next", nextStopObj);
        }

        if (nextVal < 1 && traveledMeters >= arrivingAtM) {
          triggerPasAnnouncement("arriving", nextStopObj);
        }

        if (nextVal < 1 && nextBucket.current_m > 0 && traveledMeters >= currentAtM) {
          triggerPasAnnouncement("current", nextStopObj);
        }

        if (nextVal >= 1) {
          const arrivedIdx = currentSegmentIndex + 1;
          if (arrivedIdx >= stops.length - 1) {
            setIsFinished(true);
            setIsAtStop(true);
            setIsPlaying(false);
            triggerPasAnnouncement("current", stops[stops.length - 1]);
            return 1;
          }
          setCurrentSegmentIndex(arrivedIdx);
          setIsAtStop(true);
          dwellTimerRef.current = 0;
          return 0;
        }
        return nextVal;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [
    announcementDistances,
    isPlaying,
    stops,
    isFinished,
    isAtStop,
    currentSegmentIndex,
    speedKmh,
    timeScale,
    triggerPasAnnouncement,
  ]);

  const derived = useMemo<KioskSimulationState>(() => {
    if (stops.length === 0) {
      return {
        isPlaying,
        speedKmh,
        timeScale,
        currentSegmentIndex: 0,
        segmentProgress: 0,
        isAtStop: true,
        isFinished: false,
        isPasSpeaking,
        pasMuted,
        lastAnnouncementText,
        currentStop: null,
        nextStop: null,
        kmToNextStop: 0,
        etaMinutesToNextStop: null,
        totalRemainingKm: 0,
        totalDistanceKm: 0,
        routeProgressPercent: 0,
        stopStatuses: [],
      };
    }

    const currentStop = isFinished
      ? stops[stops.length - 1]
      : stops[currentSegmentIndex] || stops[0];
    const nextStop = isFinished
      ? null
      : stops[currentSegmentIndex + 1] || null;

    const segKm = nextStop?.segmentDistanceKm ?? 0;
    const kmToNextStop = isFinished
      ? 0
      : Math.max(0, Math.round((1 - segmentProgress) * segKm * 100) / 100);

    const etaMinutesToNextStop =
      !isFinished && speedKmh > 0 && kmToNextStop > 0
        ? Math.max(1, Math.round((kmToNextStop / speedKmh) * 60))
        : null;

    const coveredKm = isFinished
      ? effectiveTotalDistanceKm
      : (currentStop?.cumulativeDistanceKm || 0) + segmentProgress * segKm;
    const totalKm = effectiveTotalDistanceKm;
    const totalRemainingKm = Math.max(
      0,
      Math.round((totalKm - coveredKm) * 100) / 100
    );
    const routeProgressPercent =
      totalKm > 0 ? Math.min(100, Math.round((coveredKm / totalKm) * 100)) : 0;

    const activeLegBucket = resolvePasBucketForLegMeters(announcementDistances, Math.max(200, segKm * 1000));
    const stopStatuses = computeKioskStopStatuses({
      stopsCount: stops.length,
      currentSegmentIndex,
      isAtStop,
      isFinished,
      kmToNextStop,
      arrivingThresholdKm: activeLegBucket.arriving_m / 1000,
    });

    return {
      isPlaying,
      speedKmh: isAtStop || isFinished ? 0 : speedKmh,
      timeScale,
      currentSegmentIndex,
      segmentProgress,
      isAtStop,
      isFinished,
      isPasSpeaking,
      pasMuted,
      lastAnnouncementText,
      currentStop,
      nextStop,
      kmToNextStop,
      etaMinutesToNextStop,
      totalRemainingKm,
      totalDistanceKm: totalKm,
      routeProgressPercent,
      stopStatuses,
    };
  }, [
    stops,
    isPlaying,
    speedKmh,
    timeScale,
    currentSegmentIndex,
    segmentProgress,
    isAtStop,
    isFinished,
    isPasSpeaking,
    pasMuted,
    lastAnnouncementText,
    effectiveTotalDistanceKm,
    announcementDistances,
  ]);

  return {
    state: derived,
    configuredSpeedKmh: speedKmh,
    setSpeedKmh,
    setTimeScale,
    setPasMuted,
    play: () => {
      if (isFinished) {
        reset();
      }
      setIsPlaying(true);
    },
    pause: () => setIsPlaying(false),
    reset,
    jumpToStop,
    triggerManualAnnouncement: (stage: KioskPasStage, stopIdx: number) => {
      const target = stops[stopIdx];
      if (!target) return;
      triggeredAnnouncementsRef.current.delete(
        `${stage}:${target.id}:${target.order}`
      );
      triggerPasAnnouncement(stage, target);
    },
  };
}
