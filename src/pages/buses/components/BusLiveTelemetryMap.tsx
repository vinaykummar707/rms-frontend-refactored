import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Marker, NavigationControl, type MapRef } from "react-map-gl/maplibre";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
import { BusMapMarker } from "@/components/common/BusMapMarker";
import { getMapSeriesPalette } from "@/lib/theme/mapColors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/StateFeedback";
import {
  formatPacketAge,
  getBusTelemetryStatus,
  type BusTelemetryStatus,
} from "@/features/buses/services/busTelemetryService";
import type { IBusTelemetryLatest, IBusWithCameras } from "@/shared/types/bus";
import {
  Activity,
  AlertTriangle,
  Bus,
  Building2,
  Camera,
  Fuel,
  Gauge,
  LocateFixed,
  MapPinOff,
  Radio,
  Thermometer,
  Warehouse,
} from "lucide-react";

interface BusLiveTelemetryMapProps {
  buses: IBusWithCameras[];
  telemetryByBusId: Map<string, IBusTelemetryLatest>;
  isLoading?: boolean;
  onOpenTelemetry: (bus: IBusWithCameras) => void;
  fleetScope?: "depot" | "org";
  onFleetScopeChange?: (scope: "depot" | "org") => void;
  canToggleScope?: boolean;
}

type StatusFilter = "all" | "moving" | "idle" | "fault" | "offline";

const STATUS_BADGE_MAP: Record<
  BusTelemetryStatus,
  {
    label: string;
    variant: "success" | "info" | "destructive" | "warning" | "secondary";
    pinClass: string;
  }
> = {
  moving: {
    label: "Moving",
    variant: "success",
    pinClass: "border-success-foreground/40 bg-success text-success-foreground",
  },
  idle: {
    label: "Idle",
    variant: "info",
    pinClass: "border-info-foreground/40 bg-info text-info-foreground",
  },
  fault: {
    label: "Fault",
    variant: "destructive",
    pinClass: "border-destructive-foreground/40 bg-destructive text-destructive-foreground",
  },
  offline: {
    label: "Offline",
    variant: "warning",
    pinClass: "border-warning-foreground/40 bg-warning text-warning-foreground",
  },
  none: {
    label: "No Signal",
    variant: "secondary",
    pinClass: "border-border bg-muted text-muted-foreground",
  },
};

export function BusLiveTelemetryMap({
  buses,
  telemetryByBusId,
  isLoading = false,
  onOpenTelemetry,
  fleetScope = "depot",
  onFleetScopeChange,
  canToggleScope = false,
}: BusLiveTelemetryMapProps) {
  const mapRef = useRef<MapRef | null>(null);
  const lastFitSignatureRef = useRef<string>("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const seriesPalette = useMemo(() => getMapSeriesPalette(), []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const enrichedBuses = useMemo(() => {
    return buses.map((bus, index) => {
      const latest = telemetryByBusId.get(bus.id) ?? null;
      const status = getBusTelemetryStatus(latest, nowMs);
      const hasCoords =
        latest?.latitude !== null &&
        latest?.latitude !== undefined &&
        latest?.longitude !== null &&
        latest?.longitude !== undefined &&
        Number.isFinite(latest.latitude) &&
        Number.isFinite(latest.longitude);
      const markerColor = seriesPalette[index % seriesPalette.length] || "var(--primary)";
      return { bus, latest, status, hasCoords, markerColor };
    });
  }, [buses, nowMs, seriesPalette, telemetryByBusId]);

  const counts = useMemo(() => {
    const c = { all: enrichedBuses.length, moving: 0, idle: 0, fault: 0, offline: 0 };
    for (const item of enrichedBuses) {
      if (item.status === "moving") c.moving += 1;
      else if (item.status === "idle") c.idle += 1;
      else if (item.status === "fault") c.fault += 1;
      else if (item.status === "offline") c.offline += 1;
    }
    return c;
  }, [enrichedBuses]);

  const filteredList = useMemo(() => {
    return enrichedBuses.filter((item) => {
      if (filter === "all") return true;
      return item.status === filter;
    });
  }, [enrichedBuses, filter]);

  const mappedBuses = useMemo(() => {
    const withCoords = filteredList.filter((item) => item.hasCoords);

    // Group buses sharing identical coordinates so markers don't stack invisibly on top of each other
    const coordGroups = new Map<string, number>();
    const groupTotals = new Map<string, number>();

    for (const item of withCoords) {
      const key = `${item.latest!.latitude!.toFixed(5)},${item.latest!.longitude!.toFixed(5)}`;
      groupTotals.set(key, (groupTotals.get(key) ?? 0) + 1);
    }

    return withCoords.map((item) => {
      const lat = item.latest!.latitude!;
      const lng = item.latest!.longitude!;
      const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
      const total = groupTotals.get(key) ?? 1;
      const index = coordGroups.get(key) ?? 0;
      coordGroups.set(key, index + 1);

      if (total === 1) {
        return { ...item, displayLat: lat, displayLng: lng };
      }

      const angle = (2 * Math.PI * index) / total;
      const offsetRadius = 0.00022;
      return {
        ...item,
        displayLat: lat + Math.sin(angle) * offsetRadius,
        displayLng: lng + Math.cos(angle) * offsetRadius,
      };
    });
  }, [filteredList]);

  const selectedEntry = useMemo(() => {
    if (mappedBuses.length === 0) return null;
    return (
      mappedBuses.find((item) => item.bus.id === selectedBusId) || mappedBuses[0] || null
    );
  }, [mappedBuses, selectedBusId]);

  const fitFleetBounds = useCallback(() => {
    if (!mapRef.current || mappedBuses.length === 0) return;
    if (mappedBuses.length === 1) {
      const only = mappedBuses[0];
      mapRef.current.flyTo({
        center: [only.displayLng, only.displayLat],
        zoom: 14,
        duration: 600,
      });
      return;
    }

    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (const item of mappedBuses) {
      if (item.displayLng < minLng) minLng = item.displayLng;
      if (item.displayLng > maxLng) maxLng = item.displayLng;
      if (item.displayLat < minLat) minLat = item.displayLat;
      if (item.displayLat > maxLat) maxLat = item.displayLat;
    }

    mapRef.current.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 72, maxZoom: 15, duration: 600 }
    );
  }, [mappedBuses]);

  const mappedSignature = useMemo(
    () => `${fleetScope}:${filter}:${mappedBuses.map((b) => b.bus.id).join(",")}`,
    [filter, fleetScope, mappedBuses]
  );

  useEffect(() => {
    if (mappedBuses.length === 0) {
      lastFitSignatureRef.current = "";
      return;
    }
    if (lastFitSignatureRef.current === mappedSignature) return;
    const timer = window.setTimeout(() => {
      fitFleetBounds();
      lastFitSignatureRef.current = mappedSignature;
    }, 200);
    return () => window.clearTimeout(timer);
  }, [fitFleetBounds, mappedBuses.length, mappedSignature]);

  const initialViewState = useMemo(() => {
    const first = mappedBuses[0];
    return {
      longitude: first?.displayLng ?? 77.5946,
      latitude: first?.displayLat ?? 12.9716,
      zoom: first ? 12 : 5,
    };
  }, [mappedBuses]);

  const focusBusOnMap = (entry: (typeof mappedBuses)[number]) => {
    setSelectedBusId(entry.bus.id);
    mapRef.current?.flyTo({
      center: [entry.displayLng, entry.displayLat],
      zoom: 14.5,
      duration: 600,
    });
  };

  if (!isLoading && enrichedBuses.every((b) => !b.hasCoords)) {
    return (
      <div className="space-y-3">
        {canToggleScope && onFleetScopeChange && (
          <div className="flex items-center justify-end rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="xs"
                variant={fleetScope === "depot" ? "default" : "outline"}
                onClick={() => onFleetScopeChange("depot")}
              >
                <Warehouse className="size-3.5" data-icon="inline-start" />
                Current Depot
              </Button>
              <Button
                type="button"
                size="xs"
                variant={fleetScope === "org" ? "default" : "outline"}
                onClick={() => onFleetScopeChange("org")}
              >
                <Building2 className="size-3.5" data-icon="inline-start" />
                All Depots
              </Button>
            </div>
          </div>
        )}
        <EmptyState
          icon={<Radio className="size-5 text-primary" />}
          title="No Live GPS Coordinates Yet"
          description="Buses appear on the live fleet map once their onboard CAN/GPS unit transmits a telemetry packet with latitude and longitude."
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Status filter & Fleet Scope strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "all", label: "All Fleet", count: counts.all },
              { key: "moving", label: "Moving", count: counts.moving },
              { key: "idle", label: "Idle", count: counts.idle },
              { key: "fault", label: "Faults", count: counts.fault },
              { key: "offline", label: "Offline", count: counts.offline },
            ] as const
          ).map((pill) => (
            <Button
              key={pill.key}
              type="button"
              size="xs"
              variant={filter === pill.key ? "default" : "outline"}
              onClick={() => setFilter(pill.key)}
            >
              <span>{pill.label}</span>
              <span className="ml-1 rounded-full bg-background/20 px-1.5 py-0.2 text-[10px] tabular-nums">
                {pill.count}
              </span>
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canToggleScope && onFleetScopeChange && (
            <>
              <Button
                type="button"
                size="xs"
                variant={fleetScope === "depot" ? "default" : "outline"}
                onClick={() => onFleetScopeChange("depot")}
              >
                <Warehouse className="size-3.5" data-icon="inline-start" />
                Current Depot
              </Button>
              <Button
                type="button"
                size="xs"
                variant={fleetScope === "org" ? "default" : "outline"}
                onClick={() => onFleetScopeChange("org")}
              >
                <Building2 className="size-3.5" data-icon="inline-start" />
                All Depots
              </Button>
            </>
          )}

          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={fitFleetBounds}
            disabled={mappedBuses.length === 0}
          >
            <LocateFixed className="size-3.5" data-icon="inline-start" />
            Fit Fleet ({mappedBuses.length})
          </Button>
        </div>
      </div>

      {/* Live Map + Fleet Roster Split */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="relative h-[540px] w-full overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:col-span-8">
          <OpenFreeMap
            ref={mapRef}
            initialViewState={initialViewState}
            style={{ width: "100%", height: "100%" }}
          >
            <NavigationControl position="top-right" />

            {mappedBuses.map((entry) => {
              const { bus, latest, status, displayLat, displayLng, markerColor } = entry;
              const isSelected = selectedEntry?.bus.id === bus.id;

              return (
                <Marker
                  key={bus.id}
                  longitude={displayLng}
                  latitude={displayLat}
                  anchor="center"
                  onClick={(e) => {
                    e.originalEvent.stopPropagation();
                    setSelectedBusId(bus.id);
                  }}
                >
                  <BusMapMarker
                    label={bus.registration_number}
                    color={markerColor}
                    selected={isSelected}
                    hasFault={status === "fault"}
                    activePulse={status === "moving"}
                    bearing={latest?.heading_deg}
                    size="md"
                    ariaLabel={`Select bus ${bus.registration_number}`}
                    onClick={() => setSelectedBusId(bus.id)}
                  />
                </Marker>
              );
            })}
          </OpenFreeMap>

          {/* Selected Bus Overlay Card */}
          {selectedEntry && selectedEntry.latest && (
            <div className="absolute right-3 bottom-3 left-3 z-10 sm:right-auto sm:w-[340px]">
              <div className="space-y-2.5 rounded-xl border border-border bg-card/95 p-3.5 shadow-lg backdrop-blur-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex size-5 shrink-0 items-center justify-center rounded-md text-primary-foreground"
                        style={{ backgroundColor: selectedEntry.markerColor }}
                      >
                        <Bus className="size-3.5" />
                      </span>
                      <span className="truncate font-mono text-sm font-bold text-foreground">
                        {selectedEntry.bus.registration_number}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {selectedEntry.bus.device_id
                        ? `OBU: ${selectedEntry.bus.device_id}`
                        : "Unassigned OBU"}
                      {" • "}
                      {formatPacketAge(selectedEntry.latest.recorded_at, nowMs)}
                    </p>
                  </div>

                  <Badge variant={STATUS_BADGE_MAP[selectedEntry.status].variant}>
                    {STATUS_BADGE_MAP[selectedEntry.status].label}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-surface-sunken p-2 text-xs">
                  <div className="space-y-0.5">
                    <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Gauge className="size-3" />
                      Speed
                    </span>
                    <p className="font-mono font-semibold tabular-nums text-foreground">
                      {selectedEntry.latest.speed_kmh !== null &&
                      selectedEntry.latest.speed_kmh !== undefined
                        ? `${Math.round(selectedEntry.latest.speed_kmh)} km/h`
                        : "—"}
                    </p>
                  </div>

                  <div className="space-y-0.5">
                    <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Fuel className="size-3" />
                      Fuel
                    </span>
                    <p className="font-mono font-semibold tabular-nums text-foreground">
                      {selectedEntry.latest.fuel_level_pct !== null &&
                      selectedEntry.latest.fuel_level_pct !== undefined
                        ? `${Math.round(selectedEntry.latest.fuel_level_pct)}%`
                        : "—"}
                    </p>
                  </div>

                  <div className="space-y-0.5">
                    <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Thermometer className="size-3" />
                      Temp
                    </span>
                    <p className="font-mono font-semibold tabular-nums text-foreground">
                      {selectedEntry.latest.coolant_temp_c !== null &&
                      selectedEntry.latest.coolant_temp_c !== undefined
                        ? `${Math.round(selectedEntry.latest.coolant_temp_c)}°C`
                        : "—"}
                    </p>
                  </div>
                </div>

                {(selectedEntry.latest.dtc_codes?.length ?? 0) > 0 && (
                  <div className="flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive-subtle px-2.5 py-1.5 text-xs text-destructive-subtle-foreground">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    <span className="truncate font-mono font-medium">
                      DTC: {(selectedEntry.latest.dtc_codes ?? []).join(", ")}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Camera className="size-3.5" />
                    {selectedEntry.bus.bus_cameras?.length || 0} camera(s)
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => onOpenTelemetry(selectedEntry.bus)}
                  >
                    <Activity className="size-3.5" data-icon="inline-start" />
                    Inspect CAN &amp; Cameras
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Fleet Roster Panel showing all mapped & unmapped buses */}
        <div className="flex h-[540px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-surface lg:col-span-4">
          <div className="flex items-center justify-between border-b border-border bg-surface-sunken px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-foreground">Fleet Vehicles</p>
              <p className="text-[11px] text-muted-foreground">
                {mappedBuses.length} mapped •{" "}
                {Math.max(0, filteredList.length - mappedBuses.length)} awaiting GPS
              </p>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              {fleetScope === "org" ? "All Depots" : "Depot"}
            </Badge>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {filteredList.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center text-xs text-muted-foreground">
                No buses match the selected filter.
              </div>
            ) : (
              filteredList.map((item) => {
                const mappedEntry = mappedBuses.find((m) => m.bus.id === item.bus.id);
                const badge = STATUS_BADGE_MAP[item.status];
                const isSelected = selectedEntry?.bus.id === item.bus.id;

                return (
                  <div
                    key={item.bus.id}
                    className={`rounded-lg border p-2.5 transition-colors ${
                      isSelected
                        ? "border-brand-border bg-brand-subtle/60"
                        : "border-border bg-surface-sunken/50 hover:bg-surface-hover"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (mappedEntry) {
                            focusBusOnMap(mappedEntry);
                          }
                        }}
                        disabled={!mappedEntry}
                        className="min-w-0 flex-1 text-left focus:outline-none disabled:cursor-default"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.markerColor }}
                          />
                          <span className="truncate font-mono text-xs font-bold text-foreground">
                            {item.bus.registration_number}
                          </span>
                          <Badge variant={badge.variant} className="text-[10px]">
                            {badge.label}
                          </Badge>
                        </div>

                        {item.hasCoords && item.latest ? (
                          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                            {item.latest.speed_kmh != null
                              ? `${Math.round(item.latest.speed_kmh)} km/h`
                              : "—"}{" "}
                            • {formatPacketAge(item.latest.recorded_at, nowMs)}
                          </p>
                        ) : (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <MapPinOff className="size-3" />
                            Awaiting GPS packet
                          </p>
                        )}
                      </button>

                      <Button
                        type="button"
                        size="icon-xs"
                        variant="soft"
                        onClick={() => onOpenTelemetry(item.bus)}
                        aria-label={`Open telemetry page for ${item.bus.registration_number}`}
                      >
                        <Activity className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
