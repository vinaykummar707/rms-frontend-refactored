import type { KioskPasStage } from "@/features/busKiosk/utils/pasAudioPlayer";
import type { RoadRoute } from "../services/roadRoutingService";
import { measureJourneyLeg, positionAlongJourneyLeg } from "./journeyGeometry";

export type AnnouncementMarkerStatus = "upcoming" | "queued" | "playing" | "played";

export interface AnnouncementMarkerItem {
  id: string;
  stage: KioskPasStage;
  stopIndex: number;
  stopName: string;
  text: string;
  entries?: readonly { language: string; text: string }[];
  hasAudio: boolean;
  thresholdMeters: number;
  atMeters: number;
  legLengthMeters: number;
  ruleLabel: string;
  status: AnnouncementMarkerStatus;
}

export interface JourneyAnnouncementMarkerGroup {
  key: string;
  lng: number;
  lat: number;
  atStopPin: boolean;
  items: AnnouncementMarkerItem[];
}

export interface AnnouncementMarkerStopInput {
  name: string;
  coordinates?: { latitude: number; longitude: number } | null;
  stages: Record<KioskPasStage, {
    text: string;
    clips: readonly string[];
    entries?: readonly { language: string; text: string }[];
  }>;
}

export interface AnnouncementMarkerPlanLeg {
  length: number;
  cues: readonly {
    id: string;
    stage: KioskPasStage;
    stop: number;
    leg: number;
    threshold: number;
    at: number;
    redundant?: boolean;
  }[];
}

export interface AnnouncementMarkerTripProgress {
  mode: "trip" | "boards";
  phase: "idle" | "playing" | "paused" | "finished";
  activeId?: string;
  queuedIds: ReadonlySet<string>;
  seenIds: ReadonlySet<string>;
}

const metersFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const formatMeters = (value: number) => `${metersFormat.format(value)} m`;

function resolveMarkerStatus(id: string, trip?: AnnouncementMarkerTripProgress): AnnouncementMarkerStatus {
  if (!trip || trip.mode !== "trip" || trip.phase === "idle") return "upcoming";
  if (trip.activeId === id) return "playing";
  if (trip.queuedIds.has(id)) return "queued";
  if (trip.seenIds.has(id)) return "played";
  return "upcoming";
}

function formatRuleLabel(
  stage: KioskPasStage,
  thresholdMeters: number,
  fromStopName: string,
  targetStopName: string,
  isOriginDeparture = false,
): string {
  if (isOriginDeparture) return "At origin departure";
  if (stage === "next") return `${formatMeters(thresholdMeters)} after ${fromStopName}`;
  if (stage === "arriving") return `${formatMeters(thresholdMeters)} before ${targetStopName}`;
  return thresholdMeters > 0
    ? `${formatMeters(thresholdMeters)} before ${targetStopName}`
    : `At ${targetStopName} arrival`;
}

/**
 * Builds map marker groups for all non-redundant PAS stop announcements that will play
 * along the routed journey based on the configured announcement distance rules.
 */
export function buildAnnouncementMarkerGroups({
  stops,
  plan,
  legLines,
  trip,
}: {
  stops: readonly AnnouncementMarkerStopInput[];
  plan: readonly AnnouncementMarkerPlanLeg[];
  legLines: readonly RoadRoute["lines"][];
  trip?: AnnouncementMarkerTripProgress;
}): JourneyAnnouncementMarkerGroup[] {
  const groups = new Map<string, JourneyAnnouncementMarkerGroup>();

  function pushMarker(lng: number, lat: number, atStopPin: boolean, item: AnnouncementMarkerItem) {
    const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    const existing = groups.get(key);
    if (existing) {
      existing.atStopPin = existing.atStopPin || atStopPin;
      existing.items.push(item);
      return;
    }
    groups.set(key, { key, lng, lat, atStopPin, items: [item] });
  }

  const hasAnyRoutedLeg = plan.some((leg, index) => leg.length > 0 && (legLines[index + 1]?.length ?? 0) > 0);
  const origin = stops[0];
  if (hasAnyRoutedLeg && origin?.coordinates) {
    const stageMedia = origin.stages.current;
    pushMarker(origin.coordinates.longitude, origin.coordinates.latitude, true, {
      id: "0:current",
      stage: "current",
      stopIndex: 0,
      stopName: origin.name,
      text: stageMedia.text,
      entries: stageMedia.entries,
      hasAudio: stageMedia.clips.length > 0,
      thresholdMeters: 0,
      atMeters: 0,
      legLengthMeters: 0,
      ruleLabel: formatRuleLabel("current", 0, origin.name, origin.name, true),
      status: resolveMarkerStatus("0:current", trip),
    });
  }

  for (let legIndex = 0; legIndex < plan.length; legIndex++) {
    const leg = plan[legIndex];
    const lines = legLines[legIndex + 1];
    if (!leg || !lines?.length || leg.length <= 0) continue;

    const measured = measureJourneyLeg(lines);
    const fromStop = stops[legIndex];

    for (const cue of leg.cues) {
      if (cue.redundant) continue;
      const targetStop = stops[cue.stop];
      if (!targetStop) continue;

      const progress = Math.min(1, Math.max(0, cue.at / leg.length));
      const atStopPin = cue.at <= 0 || cue.at >= leg.length;
      const pos = positionAlongJourneyLeg(measured, progress);
      const fallback = progress >= 0.5 ? targetStop.coordinates : fromStop?.coordinates;
      const lng = pos?.lng ?? fallback?.longitude;
      const lat = pos?.lat ?? fallback?.latitude;
      if (lng === undefined || lat === undefined) continue;

      const stageMedia = targetStop.stages[cue.stage];
      pushMarker(lng, lat, atStopPin, {
        id: cue.id,
        stage: cue.stage,
        stopIndex: cue.stop,
        stopName: targetStop.name,
        text: stageMedia.text,
        entries: stageMedia.entries,
        hasAudio: stageMedia.clips.length > 0,
        thresholdMeters: cue.threshold,
        atMeters: cue.at,
        legLengthMeters: leg.length,
        ruleLabel: formatRuleLabel(
          cue.stage,
          cue.threshold,
          fromStop?.name ?? `Stop ${legIndex + 1}`,
          targetStop.name,
        ),
        status: resolveMarkerStatus(cue.id, trip),
      });
    }
  }

  return Array.from(groups.values());
}
