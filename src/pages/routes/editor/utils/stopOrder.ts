import type { IRouteStopRecord } from "@/shared/types/routeConfigV2";

export interface RouteSimStopOption {
  id: string;
  name: string;
  name_kn?: string;
  group: "via" | "endpoint";
  label: string;
  stopAudioUrl?: string | null;
}

interface StopCatalogItem {
  id?: string;
  name?: string;
  name_kn?: string;
  stop_audios?: Array<{ url?: string | null }> | { url?: string | null } | null;
}

interface ViaStopInput {
  id: string;
  name: string;
  name_kn?: string;
}

const findCatalogStop = (
  catalog: StopCatalogItem[],
  id: string | undefined,
  name: string
): StopCatalogItem | undefined => {
  const norm = name.toLowerCase().trim();
  return catalog.find(
    (s) =>
      (id && s.id === id) ||
      (s.name && s.name.toLowerCase().trim() === norm)
  );
};

const extractStopAudioUrl = (stop?: StopCatalogItem): string | null => {
  const audioRec = Array.isArray(stop?.stop_audios)
    ? stop?.stop_audios[0]
    : stop?.stop_audios;
  return audioRec?.url || null;
};

/**
 * Builds route stop options in journey order: Source -> Via waypoints -> Destination.
 */
export function buildOrderedRouteStopOptions({
  source,
  destination,
  viaStops,
  depotStops,
}: {
  source?: string;
  destination?: string;
  viaStops: ViaStopInput[];
  depotStops: StopCatalogItem[];
}): RouteSimStopOption[] {
  const options: RouteSimStopOption[] = [];
  const sourceVal = (source || "").trim();
  const destVal = (destination || "").trim();

  if (sourceVal) {
    const matched = findCatalogStop(depotStops, undefined, sourceVal);
    options.push({
      id: matched?.id || "source-endpoint",
      name: sourceVal,
      name_kn: matched?.name_kn,
      group: "endpoint",
      label: `Origin: ${sourceVal}`,
      stopAudioUrl: extractStopAudioUrl(matched),
    });
  }

  viaStops.forEach((via, idx) => {
    const matched = findCatalogStop(depotStops, via.id, via.name);
    options.push({
      id: matched?.id || via.id,
      name: via.name,
      name_kn: via.name_kn || matched?.name_kn,
      group: "via",
      label: `Waypoint #${idx + 1}: ${via.name}`,
      stopAudioUrl: extractStopAudioUrl(matched),
    });
  });

  if (destVal) {
    const matched = findCatalogStop(depotStops, undefined, destVal);
    options.push({
      id: matched?.id || "dest-endpoint",
      name: destVal,
      name_kn: matched?.name_kn,
      group: "endpoint",
      label: `Terminus: ${destVal}`,
      stopAudioUrl: extractStopAudioUrl(matched),
    });
  }

  return options;
}

/**
 * Orders saved IRouteStopRecord[] to match Source -> Via -> Destination journey order
 * (even when loaded from older records stored as Via -> Source -> Destination).
 */
export function orderStopRecordsByRoute(
  records: IRouteStopRecord[],
  orderedStops: RouteSimStopOption[]
): IRouteStopRecord[] {
  if (records.length <= 1 || orderedStops.length === 0) {
    return records;
  }

  const remaining = [...records];
  const ordered: IRouteStopRecord[] = [];

  for (const target of orderedStops) {
    const targetName = target.name.toLowerCase().trim();
    let matchIdx = remaining.findIndex((r) => r.stopId === target.id);
    if (matchIdx === -1 && targetName) {
      matchIdx = remaining.findIndex(
        (r) => (r.stopName || "").toLowerCase().trim() === targetName
      );
    }
    if (matchIdx !== -1) {
      ordered.push(remaining.splice(matchIdx, 1)[0]);
    }
  }

  return ordered.length > 0 ? [...ordered, ...remaining] : records;
}
