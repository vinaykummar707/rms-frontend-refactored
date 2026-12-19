import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { MapCircle, MapMarker, MapPolyline } from "@/components/maps/MapOverlays";
import { fitMapBounds, flyToPoint } from "@/lib/maps/cameraUtils";
import { getMapSemanticColors } from "@/lib/theme/mapColors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { IStopWithAudio } from "@/shared/types/stop";
import {
  CheckCircle2,
  Compass,
  LocateFixed,
  MapPin,
  Navigation,
  Play,
  Pause,
  Radio,
  Volume2,
  X,
} from "lucide-react";

function parseCoord(val?: string | number | null): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function getStopAudioUrl(stop: IStopWithAudio): string | null {
  if (!stop.stop_audios) return null;
  const first = Array.isArray(stop.stop_audios)
    ? stop.stop_audios[0]
    : stop.stop_audios;
  return first?.url || null;
}

/**
 * Inline interactive stop map showing both Up (Outbound) & Down (Return) bay pins
 * with toggleable PAS trigger radius circles (Arriving 150m + Arrival 50m).
 */
export function StopTriggerZoneMap({
  stop,
  arrivingRadiusM = 150,
  currentRadiusM = 50,
}: {
  stop: IStopWithAudio;
  arrivingRadiusM?: number;
  currentRadiusM?: number;
}) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [showRadii, setShowRadii] = useState(true);
  const mapColors = useMemo(() => getMapSemanticColors(), []);

  const upPos = useMemo(() => {
    const lat = parseCoord(stop.up_latitude);
    const lng = parseCoord(stop.up_longitude);
    return lat !== null && lng !== null ? { lat, lng } : null;
  }, [stop.up_latitude, stop.up_longitude]);

  const downPos = useMemo(() => {
    const lat = parseCoord(stop.down_latitude);
    const lng = parseCoord(stop.down_longitude);
    return lat !== null && lng !== null ? { lat, lng } : null;
  }, [stop.down_latitude, stop.down_longitude]);

  const primaryCenter = upPos || downPos;

  const fitStopView = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !primaryCenter) return;
    if (upPos && downPos) {
      const samePoint =
        Math.abs(upPos.lat - downPos.lat) < 0.0001 &&
        Math.abs(upPos.lng - downPos.lng) < 0.0001;
      if (samePoint) {
        flyToPoint(map, upPos, 16, 400);
      } else {
        fitMapBounds(
          map,
          {
            north: Math.max(upPos.lat, downPos.lat) + 0.0012,
            south: Math.min(upPos.lat, downPos.lat) - 0.0012,
            east: Math.max(upPos.lng, downPos.lng) + 0.0012,
            west: Math.min(upPos.lng, downPos.lng) - 0.0012,
          },
          { padding: 44, maxZoom: 17 }
        );
      }
      return;
    }
    flyToPoint(map, primaryCenter, 16, 400);
  }, [downPos, mapReady, primaryCenter, upPos]);

  useEffect(() => {
    fitStopView();
  }, [fitStopView]);

  if (!primaryCenter) {
    return (
      <div className="flex h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-sunken/40 px-4 text-center">
        <MapPin className="size-6 text-muted-foreground" />
        <p className="text-xs font-semibold text-foreground">
          No GPS Coordinates Set for {stop.name}
        </p>
        <p className="max-w-xs text-[11px] text-muted-foreground">
          Edit this stop to pick Up (Outbound) and Down (Return) bay locations on the map.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border/80 bg-card shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-card px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-foreground">
            Live Stop Placement &amp; PAS Trigger Radii
          </span>
          {upPos && (
            <Badge variant="brand" className="h-4 px-1.5 text-[10px]">
              <Navigation className="size-2.5" data-icon="inline-start" />
              Up Bay
            </Badge>
          )}
          {downPos && (
            <Badge variant="info" className="h-4 px-1.5 text-[10px]">
              <Compass className="size-2.5" data-icon="inline-start" />
              Down Bay
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={showRadii ? "primary" : "neutral"}
            onClick={() => setShowRadii((v) => !v)}
          >
            <Radio className="size-3" data-icon="inline-start" />
            PAS Radii ({arrivingRadiusM}m / {currentRadiusM}m)
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="border-border bg-card text-foreground"
            onClick={fitStopView}
          >
            <LocateFixed className="size-3" data-icon="inline-start" />
            Center
          </Button>
        </div>
      </div>

      <div className="relative h-[300px] w-full bg-surface-sunken">
        <GoogleMapView
          mapRef={mapRef}
          defaultCenter={primaryCenter}
          defaultZoom={16}
          onMapReady={() => setMapReady(true)}
        >
          {showRadii && upPos && (
            <>
              <MapCircle
                center={upPos}
                radiusMeters={arrivingRadiusM}
                strokeColor={mapColors.info}
                fillOpacity={0.1}
                strokeWeight={1.5}
                zIndex={1}
              />
              <MapCircle
                center={upPos}
                radiusMeters={currentRadiusM}
                strokeColor={mapColors.primary}
                fillOpacity={0.18}
                strokeWeight={2}
                zIndex={2}
              />
            </>
          )}

          {showRadii && downPos && (
            <MapCircle
              center={downPos}
              radiusMeters={currentRadiusM}
              strokeColor={mapColors.info}
              fillOpacity={0.14}
              strokeWeight={1.5}
              zIndex={2}
            />
          )}

          {upPos && downPos && (
            <MapPolyline
              positions={[
                [upPos.lng, upPos.lat],
                [downPos.lng, downPos.lat],
              ]}
              color={mapColors.info}
              weight={2.5}
              opacity={0.7}
              dashed
              zIndex={3}
            />
          )}

          {upPos && (
            <MapMarker position={upPos} anchor="bottom" zIndex={12}>
              <div className="flex items-center gap-1 rounded-full border border-primary bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground shadow-elevated">
                <Navigation className="size-3" />
                <span>UP · {stop.name}</span>
              </div>
            </MapMarker>
          )}

          {downPos && (
            <MapMarker position={downPos} anchor="bottom" zIndex={11}>
              <div className="flex items-center gap-1 rounded-full border border-info bg-info px-2 py-0.5 text-[10px] font-bold text-info-foreground shadow-elevated">
                <Compass className="size-3" />
                <span>DOWN · {stop.name}</span>
              </div>
            </MapMarker>
          )}
        </GoogleMapView>
      </div>
    </div>
  );
}

type ReadinessFilter = "all" | "ready" | "no_audio";

/**
 * Full depot-wide Stop Readiness Map showing all mapped stops color-coded by
 * GPS + PAS Audio completeness, with click-to-inspect and audio preview.
 */
export function DepotStopsReadinessMap({
  stops,
  playingAudioUrl,
  onPlayAudio,
  onSelectStop,
}: {
  stops: IStopWithAudio[];
  playingAudioUrl: string | null;
  onPlayAudio: (url: string) => void;
  onSelectStop: (stopId: string) => void;
}) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [filter, setFilter] = useState<ReadinessFilter>("all");
  const [showRadii, setShowRadii] = useState(false);
  const [focusedStopId, setFocusedStopId] = useState<string | null>(null);
  const mapColors = useMemo(() => getMapSemanticColors(), []);

  const mappedStops = useMemo(() => {
    return stops
      .map((s) => {
        const lat = parseCoord(s.up_latitude) ?? parseCoord(s.down_latitude);
        const lng = parseCoord(s.up_longitude) ?? parseCoord(s.down_longitude);
        if (lat === null || lng === null) return null;
        const audioUrl = getStopAudioUrl(s);
        return {
          stop: s,
          lat,
          lng,
          audioUrl,
          hasAudio: Boolean(audioUrl),
          hasBothDirections: Boolean(
            parseCoord(s.up_latitude) !== null &&
              parseCoord(s.down_latitude) !== null
          ),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [stops]);

  const readyCount = useMemo(
    () => mappedStops.filter((s) => s.hasAudio).length,
    [mappedStops]
  );
  const noAudioCount = mappedStops.length - readyCount;

  const visibleStops = useMemo(() => {
    if (filter === "ready") return mappedStops.filter((s) => s.hasAudio);
    if (filter === "no_audio") return mappedStops.filter((s) => !s.hasAudio);
    return mappedStops;
  }, [filter, mappedStops]);

  const focusedEntry = useMemo(
    () => visibleStops.find((s) => s.stop.id === focusedStopId) ?? null,
    [focusedStopId, visibleStops]
  );

  const fitAllStops = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapReady || visibleStops.length === 0) return;
    if (visibleStops.length === 1) {
      flyToPoint(map, { lat: visibleStops[0].lat, lng: visibleStops[0].lng }, 15, 450);
      return;
    }
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const s of visibleStops) {
      if (s.lat < minLat) minLat = s.lat;
      if (s.lat > maxLat) maxLat = s.lat;
      if (s.lng < minLng) minLng = s.lng;
      if (s.lng > maxLng) maxLng = s.lng;
    }
    fitMapBounds(
      map,
      { north: maxLat, south: minLat, east: maxLng, west: minLng },
      { padding: 52, maxZoom: 15 }
    );
  }, [mapReady, visibleStops]);

  useEffect(() => {
    fitAllStops();
  }, [fitAllStops]);

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3.5 py-2.5 shadow-2xs">
        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[filter]}
          onValueChange={(vals) => {
            const next = vals[0];
            if (next === "all" || next === "ready" || next === "no_audio") {
              setFilter(next);
            }
          }}
          aria-label="Filter depot stops by PAS readiness"
        >
          <ToggleGroupItem value="all" className="h-7 px-2.5 text-xs tabular-nums">
            All Mapped ({mappedStops.length})
          </ToggleGroupItem>
          <ToggleGroupItem value="ready" className="h-7 px-2.5 text-xs tabular-nums">
            GPS + Audio ({readyCount})
          </ToggleGroupItem>
          <ToggleGroupItem value="no_audio" className="h-7 px-2.5 text-xs tabular-nums">
            Missing Audio ({noAudioCount})
          </ToggleGroupItem>
        </ToggleGroup>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={showRadii ? "primary" : "neutral"}
            onClick={() => setShowRadii((v) => !v)}
          >
            <Radio className="size-3.5" data-icon="inline-start" />
            PAS Radii (150m)
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="border-border bg-card text-foreground"
            onClick={fitAllStops}
            disabled={visibleStops.length === 0}
          >
            <LocateFixed className="size-3.5" data-icon="inline-start" />
            Fit All
          </Button>
        </div>
      </div>

      {/* Full Map Canvas */}
      <div className="relative h-[540px] w-full overflow-hidden rounded-xl border border-border bg-surface-sunken shadow-surface">
        {visibleStops.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <MapPin className="size-8 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">
              No Mapped Stops Match This Filter
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Assign GPS coordinates to stops in this depot to inspect spatial coverage and PAS readiness.
            </p>
          </div>
        ) : (
          <>
            <GoogleMapView
              mapRef={mapRef}
              defaultCenter={{ lat: visibleStops[0].lat, lng: visibleStops[0].lng }}
              defaultZoom={13}
              onMapReady={() => setMapReady(true)}
            >
              {showRadii &&
                visibleStops.map((entry) => (
                  <MapCircle
                    key={`rad-${entry.stop.id}`}
                    center={{ lat: entry.lat, lng: entry.lng }}
                    radiusMeters={150}
                    strokeColor={
                      entry.hasAudio ? mapColors.success : mapColors.warning
                    }
                    fillOpacity={0.1}
                    strokeWeight={1}
                    zIndex={1}
                  />
                ))}

              {visibleStops.map((entry) => {
                const isSelected = focusedStopId === entry.stop.id;
                const isInactive = entry.stop.active === false;
                return (
                  <MapMarker
                    key={entry.stop.id}
                    position={{ lat: entry.lat, lng: entry.lng }}
                    anchor="bottom"
                    zIndex={isSelected ? 30 : 10}
                    clickable
                    onClick={() => setFocusedStopId(entry.stop.id)}
                  >
                    <div
                      className={cn(
                        "flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-sm transition-transform",
                        isSelected && "scale-110 ring-2 ring-primary/35",
                        isInactive
                          ? "border-border bg-muted text-muted-foreground"
                          : entry.hasAudio
                            ? "border-success bg-success text-success-foreground"
                            : "border-warning bg-warning text-warning-foreground"
                      )}
                    >
                      {entry.hasAudio ? (
                        <CheckCircle2 className="size-3" />
                      ) : (
                        <MapPin className="size-3" />
                      )}
                      <span className="max-w-[110px] truncate">
                        {entry.stop.name}
                      </span>
                    </div>
                  </MapMarker>
                );
              })}
            </GoogleMapView>

            {/* Legend */}
            <div className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-2 rounded-lg border border-border/80 bg-card/95 px-2.5 py-1.5 text-[11px] font-medium shadow-elevated backdrop-blur-xs">
              <span className="inline-flex items-center gap-1 text-foreground">
                <span className="size-2 rounded-full bg-success" />
                GPS + Audio
              </span>
              <span className="inline-flex items-center gap-1 text-foreground">
                <span className="size-2 rounded-full bg-warning" />
                No Audio
              </span>
            </div>

            {focusedEntry && (
              <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex w-[290px] flex-col gap-2.5 rounded-xl border border-border bg-card/95 p-3 shadow-elevated backdrop-blur-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">
                      {focusedEntry.stop.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {focusedEntry.lat.toFixed(5)}, {focusedEntry.lng.toFixed(5)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFocusedStopId(null)}
                    aria-label="Close stop card"
                    className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={focusedEntry.hasAudio ? "success" : "warning"}
                    className="text-[10px]"
                  >
                    <Volume2 className="size-3" data-icon="inline-start" />
                    {focusedEntry.hasAudio ? "PAS Audio Ready" : "Missing Audio"}
                  </Badge>
                  {focusedEntry.hasBothDirections && (
                    <Badge variant="info" className="text-[10px]">
                      Up &amp; Down Bays
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {focusedEntry.audioUrl && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      className="border-border bg-card text-foreground"
                      onClick={() => onPlayAudio(focusedEntry.audioUrl!)}
                    >
                      {playingAudioUrl === focusedEntry.audioUrl ? (
                        <Pause className="size-3" data-icon="inline-start" />
                      ) : (
                        <Play className="size-3" data-icon="inline-start" />
                      )}
                      {playingAudioUrl === focusedEntry.audioUrl ? "Pause" : "Play"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    className="flex-1"
                    onClick={() => onSelectStop(focusedEntry.stop.id)}
                  >
                    Inspect Stop
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
