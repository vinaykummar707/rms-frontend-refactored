import { resolveKioskStageAudioUrl, type KioskPasStage } from "@/features/busKiosk/utils/pasAudioPlayer";
import { getDefaultSingleSimulation } from "@/config/constants/defaultRouteValues";
import { buildJourneyStops, type JourneyStopsInput } from "@/features/routes/utils/journeyStops";
import { computeSyncAnnouncementText } from "@/features/routes/utils/routeAnnouncementTransliteration";
import type { JourneyPathEdits } from "@/features/routes/utils/journeyPathEdits";
import type { PasAnnouncementDistancesConfig } from "@/features/routes/utils/pasAnnouncementDistances";
import type {
  IRouteStageAudioRecord,
  IRouteStopRecord,
  Position,
  ScrollType,
  Simulation,
} from "@/shared/types/routeConfigV2";
import type { IStageAudio } from "@/shared/types/stageAudio";
import type { IStopWithAudio } from "@/shared/types/stop";

export interface StageLanguageMedia {
  language: string;
  text: string;
  slide: Simulation;
  clips: string[];
  hasPrefix: boolean;
}

export interface StageAnnouncementMedia {
  text: string;
  slide: Simulation;
  clips: string[];
  hasPrefix: boolean;
  entries: StageLanguageMedia[];
}

export interface RouteSimulationSnapshot extends JourneyStopsInput {
  routeNumber: string;
  catalog: IStopWithAudio[];
  canUsePAS: boolean;
  splitRoute: boolean;
  boards: Record<"front" | "side" | "rear" | "internal", Simulation[]>;
  pathScope: string;
  pathEdits: JourneyPathEdits;
  language: string;
  languages?: string[];
  stopRecords: IRouteStopRecord[];
  stageRecords: IRouteStageAudioRecord[];
  stageAudios: IStageAudio[];
  rules: PasAnnouncementDistancesConfig;
  announcementDisplay: {
    width: Simulation["width"];
    height: Simulation["height"];
    fontHeight: number;
    fontWeight: "Regular" | "Bold";
    position?: Position;
    scrollType?: ScrollType;
    scrollSpeed?: number;
    vAlign?: "Top" | "Center" | "Bottom";
    autoFit?: boolean;
    threshold?: number;
    spaceWidth?: number;
  };
}

const PAS_STAGES = ["current", "next", "arriving"] as const;
const normalizeName = (name: string) => name.trim().toLowerCase();

export function resolveSnapshotLanguages(snapshot: Pick<RouteSimulationSnapshot, "language" | "languages">): string[] {
  const raw = snapshot.languages?.length ? snapshot.languages : [snapshot.language];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const code of raw) {
    const trimmed = code.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result.length ? result : ["en"];
}

export function prepareSimulationStops(snapshot: RouteSimulationSnapshot) {
  const languages = resolveSnapshotLanguages(snapshot);
  const stops = buildJourneyStops(snapshot);

  const prefixesByLang = languages.map((lang) => ({
    language: lang,
    prefixes: Object.fromEntries(PAS_STAGES.map((stage) => [
      stage, resolveKioskStageAudioUrl(stage, lang, snapshot.stageRecords, snapshot.stageAudios),
    ])) as Record<KioskPasStage, string | null>,
  }));

  return stops.map((stop) => {
    const name = normalizeName(stop.name);
    const via = stop.role === "Via"
      ? snapshot.waypoints.find((candidate) => (stop.id && candidate.id === stop.id) || normalizeName(candidate.name) === name)
      : undefined;
    const stopId = stop.id ?? via?.id;
    const directory = (stopId ? snapshot.catalog.find((entry) => entry.id === stopId) : undefined)
      ?? snapshot.catalog.find((entry) => normalizeName(entry.name) === name);
    const saved = (stopId || directory?.id
      ? snapshot.stopRecords.find((entry) => entry.stopId === (stopId || directory?.id))
      : undefined)
      ?? snapshot.stopRecords.find((entry) => normalizeName(entry.stopName || "") === name);
    const audio = Array.isArray(directory?.stop_audios) ? directory.stop_audios[0] : directory?.stop_audios;
    const stopAudio = saved?.audioFileUrl || audio?.url || null;

    const stages = Object.fromEntries(PAS_STAGES.map((stage) => {
      const entries: StageLanguageMedia[] = prefixesByLang.map(({ language, prefixes }) => {
        const langKey = language.toLowerCase();
        const stopText =
          saved?.languages?.find((entry) => entry.language.toLowerCase() === langKey)?.translitaratedtext ||
          saved?.stopName;
        const configuredStage = snapshot.stageRecords.find((entry) => entry.stage === stage)
          ?.languages?.find((entry) => entry.language.toLowerCase() === langKey)?.text;
        const text = configuredStage && stopText
          ? `${configuredStage} ${stopText}`
          : computeSyncAnnouncementText(
              { id: saved?.stopId || directory?.id || name, name: stopText || stop.name, name_kn: directory?.name_kn },
              stage,
              language,
            );
        const {
          width,
          height,
          fontHeight,
          fontWeight,
          position,
          scrollType,
          scrollSpeed,
          vAlign,
          autoFit,
          threshold,
          spaceWidth,
        } = snapshot.announcementDisplay;
        const slide = getDefaultSingleSimulation(text, "stop");
        slide.width = width;
        slide.height = height;
        if ("text" in slide.texts) {
          slide.texts.text = {
            ...slide.texts.text,
            text,
            fontHeight,
            fontWeight,
            language,
            position: position ?? slide.texts.text.position,
            scrollType: scrollType ?? "Right To Left",
            scrollSpeed: scrollSpeed ?? slide.texts.text.scrollSpeed,
            vAlign,
            autoFit,
            threshold,
            spaceWidth,
          };
        }
        return {
          language,
          text,
          slide,
          hasPrefix: Boolean(prefixes[stage]),
          clips: [prefixes[stage], stopAudio].filter((url): url is string => Boolean(url)),
        };
      });

      const primary = entries[0]!;
      return [stage, {
        text: primary.text,
        slide: primary.slide,
        hasPrefix: entries.every((entry) => entry.hasPrefix),
        clips: entries.flatMap((entry) => entry.clips),
        entries,
      } satisfies StageAnnouncementMedia];
    })) as Record<KioskPasStage, StageAnnouncementMedia>;

    return { ...stop, stages, hasStopAudio: Boolean(stopAudio) };
  });
}
