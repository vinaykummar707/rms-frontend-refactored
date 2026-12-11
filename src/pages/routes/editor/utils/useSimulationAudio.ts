import { useEffect, useEffectEvent, useRef } from "react";

/**
 * One clip chain owns one audio element. Pausing preserves the current clip and its position.
 * A failed clip is reported and the remaining clips can still play.
 */
export function useSimulationAudio(
  clips: readonly string[],
  playing: boolean,
  onComplete: () => void,
  onUnavailable?: () => void,
  playbackRate = 1,
) {
  const controls = useRef<((playing: boolean) => void) | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const complete = useEffectEvent(onComplete);
  const unavailable = useEffectEvent(() => onUnavailable?.());
  const shouldPlay = useEffectEvent(() => playing);
  const initialRate = useEffectEvent(() => Math.min(2.5, Math.max(0.5, playbackRate)));

  useEffect(() => {
    if (!clips.length) {
      complete();
      return;
    }
    const audio = new Audio();
    audio.preload = "auto";
    audio.playbackRate = initialRate();
    audioRef.current = audio;
    let index = 0;
    let disposed = false;
    let paused = !shouldPlay();
    let lastProgress = performance.now();
    let position = 0;
    let attempt = 0;

    function next(failed: boolean) {
      if (disposed || index >= clips.length) return;
      attempt += 1;
      if (failed) unavailable();
      index += 1;
      if (index >= clips.length) {
        audio.pause();
        complete();
      } else loadClip();
    }

    function play() {
      lastProgress = performance.now();
      const id = ++attempt;
      void audio.play().catch(() => {
        if (!paused && id === attempt) next(true);
      });
    }

    function loadClip() {
      position = 0;
      lastProgress = performance.now();
      audio.src = clips[index];
      audio.playbackRate = initialRate();
      if (!paused) play();
    }

    audio.onended = () => next(false);
    audio.onerror = () => next(true);
    controls.current = (running) => {
      if (paused === !running || index >= clips.length) return;
      paused = !running;
      if (paused) {
        attempt += 1;
        audio.pause();
      } else play();
    };
    loadClip();

    const watchdog = window.setInterval(() => {
      if (paused || index >= clips.length) return;
      if (audio.currentTime !== position) {
        position = audio.currentTime;
        lastProgress = performance.now();
      } else if (performance.now() - lastProgress >= 5000) {
        next(true);
      }
    }, 1000);

    return () => {
      disposed = true;
      controls.current = null;
      audioRef.current = null;
      window.clearInterval(watchdog);
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, [clips]);

  useEffect(() => { controls.current?.(playing); }, [playing]);
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = Math.min(2.5, Math.max(0.5, playbackRate));
    }
  }, [playbackRate]);
}
