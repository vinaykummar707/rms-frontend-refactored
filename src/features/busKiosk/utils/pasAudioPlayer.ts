import { AVAILABLE_LANGUAGES } from "@/config/constants/languages";
import type { IRouteStageAudioRecord } from "@/shared/types/routeConfigV2";
import type { IStageAudio, StageType } from "@/shared/types/stageAudio";

export type KioskPasStage = "current" | "next" | "arriving";

const STAGE_TYPE_MAP: Record<KioskPasStage, StageType> = {
  current: "current_stop",
  next: "next_stop",
  arriving: "arriving_stop",
};

function matchesLanguage(a: string, b: string): boolean {
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  return al === bl || al.startsWith(`${bl}-`) || bl.startsWith(`${al}-`);
}

/**
 * Resolves the stage announcement audio URL for a given stage and language:
 * 1) Route-embedded stage_audios
 * 2) Organization/Global stage_audios table
 * 3) Static AVAILABLE_LANGUAGES fallback
 */
export function resolveKioskStageAudioUrl(
  stage: KioskPasStage,
  lang: string,
  routeStageAudios: IRouteStageAudioRecord[] = [],
  dbStageAudios: IStageAudio[] = []
): string | null {
  if (!lang) return null;

  const routeStage = routeStageAudios.find((s) => s.stage === stage);
  const routeLang = routeStage?.languages?.find((l) =>
    matchesLanguage(l.language, lang)
  );
  if (routeLang?.audioFileUrl) {
    return routeLang.audioFileUrl;
  }

  const targetType = STAGE_TYPE_MAP[stage];
  const dbMatch = dbStageAudios.find(
    (a) => a.stage_type === targetType && matchesLanguage(a.language || "", lang)
  );
  if (dbMatch?.url) {
    return dbMatch.url;
  }

  const langLower = lang.toLowerCase();
  const preset = AVAILABLE_LANGUAGES.find(
    (l) => l.code.toLowerCase() === langLower || matchesLanguage(langLower, l.code)
  );
  if (stage === "current") return preset?.current || null;
  if (stage === "next") return preset?.next || null;
  return preset?.coming || null;
}

/**
 * Plays a stage audio clip followed sequentially by the stop audio clip.
 */
export function playKioskChainedAnnouncement(
  audioEl: HTMLAudioElement,
  stageUrl: string | null,
  stopUrl: string | null,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
  }
): boolean {
  audioEl.pause();
  audioEl.currentTime = 0;

  if (!stageUrl && !stopUrl) {
    callbacks?.onEnd?.();
    return false;
  }

  callbacks?.onStart?.();

  const finish = () => {
    audioEl.onended = null;
    audioEl.onerror = null;
    callbacks?.onEnd?.();
  };

  if (stageUrl && stopUrl) {
    audioEl.src = stageUrl;
    audioEl.onended = () => {
      audioEl.src = stopUrl;
      audioEl.onended = finish;
      audioEl.onerror = finish;
      audioEl.play().catch(finish);
    };
    audioEl.onerror = () => {
      audioEl.src = stopUrl;
      audioEl.onended = finish;
      audioEl.onerror = finish;
      audioEl.play().catch(finish);
    };
    audioEl.play().catch(finish);
    return true;
  }

  audioEl.src = (stageUrl || stopUrl) as string;
  audioEl.onended = finish;
  audioEl.onerror = finish;
  audioEl.play().catch(finish);
  return true;
}
