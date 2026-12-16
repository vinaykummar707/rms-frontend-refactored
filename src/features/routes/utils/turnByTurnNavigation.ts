import type { RoadRoute, RouteManeuverStep } from "../services/roadRoutingService";
import { GeoPoint } from "./geoMath";
import { measureJourneyLeg } from "./journeyGeometry";
import type { JourneyStop } from "./journeyStops";

export type ManeuverKind =
  | "depart"
  | "straight"
  | "slight-left"
  | "left"
  | "sharp-left"
  | "slight-right"
  | "right"
  | "sharp-right"
  | "uturn"
  | "roundabout"
  | "merge"
  | "ramp"
  | "arrive";

export interface NavigationStep {
  id: string;
  legIndex: number;
  stopName: string;
  startMeters: number;
  endMeters: number;
  distanceMeters: number;
  durationSeconds: number;
  instructionText: string;
  maneuverType: string;
  maneuverKind: ManeuverKind;
  coordinate: [number, number];
  bearingAfter: number;
}

export interface NavigationVoiceCue {
  key: string;
  text: string;
}

export interface NavigationSnapshot {
  busPosition: GeoPoint;
  bearing: number;
  currentLegIndex: number;
  nextStopName: string;
  activeSegmentStep: NavigationStep | null;
  primaryManeuver: NavigationStep;
  thenManeuver: NavigationStep | null;
  metersToNextManeuver: number;
  metersToNextStop: number;
  etaSecondsToNextStop: number | null;
  totalRemainingMeters: number;
  totalRemainingSeconds: number | null;
  upcomingSteps: NavigationStep[];
  isApproachingTurn: boolean;
  voiceCue: NavigationVoiceCue | null;
  traveledCoordinates: [number, number][][];
  remainingCoordinates: [number, number][][];
}

const DEFAULT_FALLBACK_SPEED_MPS = (30 * 1000) / 3600;
const APPROACH_THRESHOLD_METERS = 250;
const EXECUTE_THRESHOLD_METERS = 35;

const toRadians = (deg: number) => (deg * Math.PI) / 180;
const toDegrees = (rad: number) => (rad * 180) / Math.PI;

/** Computes forward azimuth in degrees [0, 360) matching map heading. */
export function computeBearingDegrees(from: GeoPoint, to: GeoPoint): number {
  if (from.lng === to.lng && from.lat === to.lat) return 0;
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLng = toRadians(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

/** Shortest signed angular difference in degrees (-180, 180]. */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  const delta = ((toDeg - fromDeg + 540) % 360) - 180;
  return delta === -180 ? 180 : delta;
}

/** Smoothly interpolates between two bearings across the 360°/0° boundary. */
export function smoothBearingDegrees(prev: number, next: number, alpha = 0.25): number {
  const delta = shortestAngleDelta(prev, next);
  return (prev + delta * Math.min(1, Math.max(0, alpha)) + 360) % 360;
}

export function formatNavDistance(meters: number): string {
  const safe = Math.max(0, meters);
  if (safe < 15) return "Now";
  if (safe < 100) return `${Math.max(10, Math.round(safe / 10) * 10)} m`;
  if (safe < 1000) return `${Math.round(safe / 50) * 50} m`;
  const km = safe / 1000;
  return `${km >= 10 ? km.toFixed(0) : km.toFixed(1)} km`;
}

export function formatNavDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return "—";
  if (seconds < 60) return "< 1 min";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

export function classifyManeuverKind(rawType: string | undefined, instructionText = ""): ManeuverKind {
  const value = `${rawType ?? ""} ${instructionText}`.toLowerCase();
  if (value.includes("destination") || value.includes("arrive")) return "arrive";
  if (value.includes("roundabout")) return "roundabout";
  if (value.includes("uturn") || value.includes("u-turn")) return "uturn";
  if (value.includes("sharp left") || value.includes("sharpleft")) return "sharp-left";
  if (value.includes("sharp right") || value.includes("sharpright")) return "sharp-right";
  if (value.includes("slight left") || value.includes("slightleft") || value.includes("keep left") || value.includes("bear left")) {
    return "slight-left";
  }
  if (value.includes("slight right") || value.includes("slightright") || value.includes("keep right") || value.includes("bear right")) {
    return "slight-right";
  }
  if (value.includes("left")) return "left";
  if (value.includes("right")) return "right";
  if (value.includes("ramp") || value.includes("exit")) return "ramp";
  if (value.includes("merge")) return "merge";
  if (value.includes("depart") || value.includes("start") || value.includes("head ")) return "depart";
  return "straight";
}

function classifyTurnAngle(deltaDeg: number): { kind: ManeuverKind; label: string; type: string } | null {
  const abs = Math.abs(deltaDeg);
  if (abs < 24) return null;
  if (abs >= 145) return { kind: "uturn", label: "Make a U-turn", type: "Uturn" };
  if (deltaDeg < 0) {
    if (abs >= 115) return { kind: "sharp-left", label: "Turn sharp left", type: "SharpLeft" };
    if (abs >= 50) return { kind: "left", label: "Turn left", type: "Left" };
    return { kind: "slight-left", label: "Bear left", type: "SlightLeft" };
  }
  if (abs >= 115) return { kind: "sharp-right", label: "Turn sharp right", type: "SharpRight" };
  if (abs >= 50) return { kind: "right", label: "Turn right", type: "Right" };
  return { kind: "slight-right", label: "Bear right", type: "SlightRight" };
}

function computeLineVertexMeters(lines: RoadRoute["lines"]): {
  flattened: [number, number][];
  vertexMeters: number[];
  totalMeters: number;
} {
  const flattened: [number, number][] = [];
  const vertexMeters: number[] = [];
  let totalMeters = 0;

  for (const part of lines) {
    for (let i = 0; i < part.length; i++) {
      const coord = part[i]!;
      if (flattened.length > 0 && i > 0) {
        const prev = flattened[flattened.length - 1]!;
        totalMeters += new GeoPoint(prev[0], prev[1]).distanceTo(new GeoPoint(coord[0], coord[1]));
      }
      flattened.push(coord);
      vertexMeters.push(totalMeters);
    }
  }

  return { flattened, vertexMeters, totalMeters };
}

function bearingAtVertex(coords: [number, number][], index: number): number {
  if (coords.length < 2) return 0;
  const start = Math.min(Math.max(0, index), coords.length - 2);
  for (let i = start; i < coords.length - 1; i++) {
    const from = new GeoPoint(coords[i]![0], coords[i]![1]);
    const to = new GeoPoint(coords[i + 1]![0], coords[i + 1]![1]);
    if (from.distanceTo(to) > 0.5) return computeBearingDegrees(from, to);
  }
  return 0;
}

/** Builds normalized turn-by-turn steps for a single route leg. */
export function buildLegNavigationSteps(params: {
  legIndex: number;
  lines: RoadRoute["lines"];
  rawSteps: RouteManeuverStep[] | null;
  stopFromName: string;
  stopToName: string;
  legMeters?: number | null;
  legSeconds?: number | null;
}): NavigationStep[] {
  const { legIndex, lines, rawSteps, stopFromName, stopToName, legMeters, legSeconds } = params;
  const { flattened, vertexMeters, totalMeters } = computeLineVertexMeters(lines);
  if (flattened.length < 2) return [];

  const effectiveTotalMeters = totalMeters > 0 ? totalMeters : Math.max(1, legMeters ?? 1);
  const scale = totalMeters > 0 ? effectiveTotalMeters / totalMeters : 1;
  const arrivalCoord = flattened[flattened.length - 1]!;

  if (rawSteps && rawSteps.length > 0) {
    const mapped: NavigationStep[] = rawSteps.map((step, idx) => {
      const fromIdx = Math.min(Math.max(0, step.fromIndex), flattened.length - 1);
      const toIdx = Math.min(Math.max(fromIdx, step.toIndex), flattened.length - 1);
      const startMeters = (vertexMeters[fromIdx] ?? 0) * scale;
      const rawEnd = (vertexMeters[toIdx] ?? totalMeters) * scale;
      const endMeters = idx === rawSteps.length - 1 ? effectiveTotalMeters : Math.max(startMeters, rawEnd);
      const kind = classifyManeuverKind(step.maneuverType, step.instructionText);
      return {
        id: `leg-${legIndex}-step-${idx}`,
        legIndex,
        stopName: stopToName,
        startMeters,
        endMeters,
        distanceMeters: Math.max(0, endMeters - startMeters),
        durationSeconds: step.durationSeconds > 0
          ? step.durationSeconds
          : Math.max(1, (endMeters - startMeters) / DEFAULT_FALLBACK_SPEED_MPS),
        instructionText: step.instructionText,
        maneuverType: step.maneuverType,
        maneuverKind: idx === 0 && kind === "straight" ? "depart" : kind,
        coordinate: flattened[fromIdx]!,
        bearingAfter: bearingAtVertex(flattened, fromIdx),
      };
    });

    const last = mapped[mapped.length - 1];
    if (!last || last.maneuverKind !== "arrive") {
      mapped.push({
        id: `leg-${legIndex}-arrive`,
        legIndex,
        stopName: stopToName,
        startMeters: effectiveTotalMeters,
        endMeters: effectiveTotalMeters,
        distanceMeters: 0,
        durationSeconds: 0,
        instructionText: `Arrive at ${stopToName}`,
        maneuverType: "Arrive",
        maneuverKind: "arrive",
        coordinate: arrivalCoord,
        bearingAfter: bearingAtVertex(flattened, flattened.length - 2),
      });
    }
    return mapped;
  }

  // Fallback geometric step synthesis when API steps are unavailable.
  const turns: Array<{ vertexIndex: number; kind: ManeuverKind; label: string; type: string }> = [];
  let prevSegmentBearing: number | null = null;
  let accumulatedSinceVertex = 0;
  let anchorIndex = 0;

  for (let i = 0; i < flattened.length - 1; i++) {
    const from = new GeoPoint(flattened[i]![0], flattened[i]![1]);
    const to = new GeoPoint(flattened[i + 1]![0], flattened[i + 1]![1]);
    const segDist = from.distanceTo(to);
    if (segDist < 1) continue;
    const segBearing = computeBearingDegrees(from, to);

    if (prevSegmentBearing !== null && accumulatedSinceVertex >= 15) {
      const turn = classifyTurnAngle(shortestAngleDelta(prevSegmentBearing, segBearing));
      if (turn) {
        turns.push({ vertexIndex: anchorIndex, ...turn });
        accumulatedSinceVertex = 0;
      }
    }
    prevSegmentBearing = segBearing;
    accumulatedSinceVertex += segDist;
    anchorIndex = i + 1;
  }

  const boundaries = [0, ...turns.map((t) => t.vertexIndex), flattened.length - 1];
  const legDuration = legSeconds && legSeconds > 0
    ? legSeconds
    : effectiveTotalMeters / DEFAULT_FALLBACK_SPEED_MPS;

  const steps: NavigationStep[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const startIdx = boundaries[i]!;
    const endIdx = boundaries[i + 1]!;
    const startMeters = (vertexMeters[startIdx] ?? 0) * scale;
    const endMeters = i === boundaries.length - 2 ? effectiveTotalMeters : (vertexMeters[endIdx] ?? totalMeters) * scale;
    const distanceMeters = Math.max(0, endMeters - startMeters);
    const turnMeta = i === 0 ? null : turns[i - 1] ?? null;

    steps.push({
      id: `leg-${legIndex}-geo-${i}`,
      legIndex,
      stopName: stopToName,
      startMeters,
      endMeters,
      distanceMeters,
      durationSeconds: effectiveTotalMeters > 0 ? (distanceMeters / effectiveTotalMeters) * legDuration : 0,
      instructionText: turnMeta
        ? turnMeta.label
        : `Proceed from ${stopFromName} toward ${stopToName}`,
      maneuverType: turnMeta ? turnMeta.type : "Depart",
      maneuverKind: turnMeta ? turnMeta.kind : "depart",
      coordinate: flattened[startIdx]!,
      bearingAfter: bearingAtVertex(flattened, startIdx),
    });
  }

  steps.push({
    id: `leg-${legIndex}-arrive`,
    legIndex,
    stopName: stopToName,
    startMeters: effectiveTotalMeters,
    endMeters: effectiveTotalMeters,
    distanceMeters: 0,
    durationSeconds: 0,
    instructionText: `Arrive at ${stopToName}`,
    maneuverType: "Arrive",
    maneuverKind: "arrive",
    coordinate: arrivalCoord,
    bearingAfter: bearingAtVertex(flattened, flattened.length - 2),
  });

  return steps;
}

/** Splits a leg's coordinates at normalized progress [0, 1] and computes position + bearing. */
export function sampleJourneyLegWithSplit(
  lines: RoadRoute["lines"],
  progress: number,
): {
  position: GeoPoint;
  bearing: number;
  traveledMeters: number;
  totalMeters: number;
  traveledCoordinates: [number, number][][];
  remainingCoordinates: [number, number][][];
} | null {
  const measured = measureJourneyLeg(lines);
  if (measured.segments.length === 0 || measured.meters === 0) return null;

  const clamped = Math.min(1, Math.max(0, progress));
  const targetMeters = clamped * measured.meters;

  const traveledCoordinates: [number, number][][] = [];
  const remainingCoordinates: [number, number][][] = [];

  let matchedPosition: GeoPoint | null = null;
  let matchedBearing = 0;
  let cursorMeters = 0;
  let splitReached = false;

  for (const part of lines) {
    if (part.length < 2) continue;
    const partTraveled: [number, number][] = [];
    const partRemaining: [number, number][] = [];

    for (let i = 0; i < part.length - 1; i++) {
      const a = part[i]!;
      const b = part[i + 1]!;
      const from = new GeoPoint(a[0], a[1]);
      const to = new GeoPoint(b[0], b[1]);
      const segLen = from.distanceTo(to);

      if (splitReached) {
        if (partRemaining.length === 0) partRemaining.push(a);
        partRemaining.push(b);
        cursorMeters += segLen;
        continue;
      }

      if (segLen === 0 || cursorMeters + segLen < targetMeters) {
        if (partTraveled.length === 0) partTraveled.push(a);
        partTraveled.push(b);
        cursorMeters += segLen;
        continue;
      }

      // Target falls within this segment.
      const fraction = segLen > 0 ? Math.min(1, Math.max(0, (targetMeters - cursorMeters) / segLen)) : 0;
      const splitLng = a[0] + (b[0] - a[0]) * fraction;
      const splitLat = a[1] + (b[1] - a[1]) * fraction;
      const splitCoord: [number, number] = [splitLng, splitLat];
      matchedPosition = new GeoPoint(splitLng, splitLat);
      matchedBearing = computeBearingDegrees(from, to);

      if (partTraveled.length === 0) partTraveled.push(a);
      partTraveled.push(splitCoord);
      partRemaining.push(splitCoord, b);
      splitReached = true;
      cursorMeters += segLen;
    }

    if (partTraveled.length >= 2) traveledCoordinates.push(partTraveled);
    if (partRemaining.length >= 2) remainingCoordinates.push(partRemaining);
  }

  if (!matchedPosition) {
    const lastSeg = measured.segments[measured.segments.length - 1]!;
    matchedPosition = clamped >= 1 ? lastSeg.to : measured.segments[0]!.from;
    matchedBearing = computeBearingDegrees(lastSeg.from, lastSeg.to);
  }

  return {
    position: matchedPosition,
    bearing: matchedBearing,
    traveledMeters: targetMeters,
    totalMeters: measured.meters,
    traveledCoordinates,
    remainingCoordinates,
  };
}

/** Computes the complete turn-by-turn snapshot for a given stop index and leg progress. */
export function computeNavigationSnapshot(params: {
  stops: readonly JourneyStop[];
  legLines: RoadRoute["lines"][];
  legMeters: Array<number | null>;
  legSeconds: Array<number | null>;
  legSteps: Array<RouteManeuverStep[] | null>;
  currentStopIndex: number;
  segmentProgress: number;
  speedKmh: number;
  isFinished?: boolean;
}): NavigationSnapshot | null {
  const {
    stops,
    legLines,
    legMeters,
    legSeconds,
    legSteps,
    currentStopIndex,
    segmentProgress,
    speedKmh,
    isFinished = false,
  } = params;

  if (stops.length < 2) return null;

  const safeStopIndex = Math.min(Math.max(0, currentStopIndex), stops.length - 2);
  const currentLegIndex = isFinished ? stops.length - 1 : safeStopIndex + 1;
  const fromStop = stops[currentLegIndex - 1];
  const toStop = stops[currentLegIndex];
  if (!fromStop || !toStop) return null;

  let activeLines = legLines[currentLegIndex] ?? [];
  if (activeLines.length === 0 && fromStop.coordinates && toStop.coordinates) {
    activeLines = [[[fromStop.coordinates.longitude, fromStop.coordinates.latitude], [toStop.coordinates.longitude, toStop.coordinates.latitude]]];
  }
  if (activeLines.length === 0) return null;

  const effectiveProgress = isFinished ? 1 : Math.min(1, Math.max(0, segmentProgress));
  const sampled = sampleJourneyLegWithSplit(activeLines, effectiveProgress);
  if (!sampled) return null;

  const allLegStepsByIndex = new Map<number, NavigationStep[]>();
  for (let legIdx = currentLegIndex; legIdx < stops.length; legIdx++) {
    const fStop = stops[legIdx - 1];
    const tStop = stops[legIdx];
    if (!fStop || !tStop) continue;
    let lines = legLines[legIdx] ?? [];
    if (lines.length === 0 && fStop.coordinates && tStop.coordinates) {
      lines = [[[fStop.coordinates.longitude, fStop.coordinates.latitude], [tStop.coordinates.longitude, tStop.coordinates.latitude]]];
    }
    if (lines.length === 0) continue;
    allLegStepsByIndex.set(
      legIdx,
      buildLegNavigationSteps({
        legIndex: legIdx,
        lines,
        rawSteps: legSteps[legIdx] ?? null,
        stopFromName: fStop.name,
        stopToName: tStop.name,
        legMeters: legMeters[legIdx],
        legSeconds: legSeconds[legIdx],
      }),
    );
  }

  const activeSteps = allLegStepsByIndex.get(currentLegIndex) ?? [];
  const scaleToApiLeg = legMeters[currentLegIndex] && legMeters[currentLegIndex]! > 0 && sampled.totalMeters > 0
    ? legMeters[currentLegIndex]! / sampled.totalMeters
    : 1;
  const traveledMeters = sampled.traveledMeters * scaleToApiLeg;
  const legTotalMeters = sampled.totalMeters * scaleToApiLeg;
  const metersToNextStop = Math.max(0, legTotalMeters - traveledMeters);

  // Locate the road segment step the bus is currently traversing.
  let activeStepIndex = activeSteps.findIndex(
    (step) => step.maneuverKind !== "arrive" && traveledMeters <= step.endMeters + 0.5,
  );
  if (activeStepIndex === -1) {
    activeStepIndex = Math.max(0, activeSteps.length - 1);
  }
  const activeSegmentStep = activeSteps[activeStepIndex] ?? null;

  // In turn-by-turn UI, the primary maneuver banner shows the UPCOMING turn/arrival at the end of activeSegmentStep.
  const primaryIndex = activeSegmentStep && activeSegmentStep.maneuverKind !== "arrive"
    ? Math.min(activeSteps.length - 1, activeStepIndex + 1)
    : activeStepIndex;
  const primaryManeuver: NavigationStep = activeSteps[primaryIndex] ?? {
    id: `leg-${currentLegIndex}-fallback-arrive`,
    legIndex: currentLegIndex,
    stopName: toStop.name,
    startMeters: legTotalMeters,
    endMeters: legTotalMeters,
    distanceMeters: 0,
    durationSeconds: 0,
    instructionText: `Arrive at ${toStop.name}`,
    maneuverType: "Arrive",
    maneuverKind: "arrive",
    coordinate: [sampled.position.lng, sampled.position.lat],
    bearingAfter: sampled.bearing,
  };
  const thenManeuver = activeSteps[primaryIndex + 1] ?? null;

  const metersToNextManeuver = Math.max(0, primaryManeuver.startMeters - traveledMeters);
  const speedMps = speedKmh > 0 ? (speedKmh * 1000) / 3600 : null;
  const etaSecondsToNextStop = speedMps ? metersToNextStop / speedMps : legSeconds[currentLegIndex] ?? null;

  // Compute total remaining distance & ETA across remaining legs.
  let totalRemainingMeters = metersToNextStop;
  let remainingFutureSeconds = 0;
  let allFutureDurationsKnown = true;
  for (let legIdx = currentLegIndex + 1; legIdx < stops.length; legIdx++) {
    const legDist = legMeters[legIdx];
    const lines = legLines[legIdx];
    const measuredDist = legDist ?? (lines?.length ? measureJourneyLeg(lines).meters : null);
    if (measuredDist !== null) {
      totalRemainingMeters += measuredDist;
      if (speedMps) {
        remainingFutureSeconds += measuredDist / speedMps;
      } else if (legSeconds[legIdx] !== null && legSeconds[legIdx] !== undefined) {
        remainingFutureSeconds += legSeconds[legIdx]!;
      } else {
        allFutureDurationsKnown = false;
      }
    }
  }

  const totalRemainingSeconds = etaSecondsToNextStop !== null && allFutureDurationsKnown
    ? etaSecondsToNextStop + remainingFutureSeconds
    : null;

  // Collect upcoming maneuvers starting with primaryManeuver, then subsequent legs.
  const upcomingSteps: NavigationStep[] = [
    ...activeSteps.slice(primaryIndex),
  ];
  for (let legIdx = currentLegIndex + 1; legIdx < stops.length; legIdx++) {
    const steps = allLegStepsByIndex.get(legIdx);
    if (steps?.length) upcomingSteps.push(...steps);
  }

  let voiceCue: NavigationVoiceCue | null = null;
  if (!isFinished) {
    if (metersToNextManeuver <= EXECUTE_THRESHOLD_METERS) {
      voiceCue = {
        key: `${primaryManeuver.id}:exec`,
        text: primaryManeuver.instructionText,
      };
    } else if (metersToNextManeuver <= APPROACH_THRESHOLD_METERS) {
      const rounded = Math.max(50, Math.round(metersToNextManeuver / 50) * 50);
      voiceCue = {
        key: `${primaryManeuver.id}:approach`,
        text: `In ${rounded} meters, ${primaryManeuver.instructionText.charAt(0).toLowerCase()}${primaryManeuver.instructionText.slice(1)}`,
      };
    }
  }

  return {
    busPosition: sampled.position,
    bearing: sampled.bearing,
    currentLegIndex,
    nextStopName: toStop.name,
    activeSegmentStep,
    primaryManeuver,
    thenManeuver,
    metersToNextManeuver,
    metersToNextStop,
    etaSecondsToNextStop,
    totalRemainingMeters,
    totalRemainingSeconds,
    upcomingSteps,
    isApproachingTurn: metersToNextManeuver <= 150 && metersToNextManeuver > 0,
    voiceCue,
    traveledCoordinates: sampled.traveledCoordinates,
    remainingCoordinates: sampled.remainingCoordinates,
  };
}
