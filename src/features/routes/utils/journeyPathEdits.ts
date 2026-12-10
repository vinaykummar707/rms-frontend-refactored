import type { Coordinates } from "@/features/stops/utils/coordinates";
import type { JourneyStop } from "./journeyStops";

export type JourneyPathEdits = Readonly<Partial<Record<string, Coordinates>>>;

export function getJourneyLegKeys(stops: readonly JourneyStop[], isReturn: boolean, scope: string) {
  const occurrences = new Map<string, number>();
  return stops.map((stop, index) => {
    const from = stops[index - 1];
    if (!from?.coordinates || !stop.coordinates) return null;
    const pair = JSON.stringify([scope, isReturn, from.name, from.coordinates, stop.name, stop.coordinates]);
    const occurrence = (occurrences.get(pair) ?? 0) + 1;
    occurrences.set(pair, occurrence);
    return `${pair}:${occurrence}`;
  });
}

export function setJourneyPathPoint(
  edits: JourneyPathEdits,
  key: string,
  point: Coordinates | null,
): JourneyPathEdits {
  const next = { ...edits };
  if (point) next[key] = point;
  else delete next[key];
  return next;
}
