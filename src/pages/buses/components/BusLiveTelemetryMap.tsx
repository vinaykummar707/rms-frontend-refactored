import { useEffect, useMemo, useRef, useState } from "react";
import { Marker, NavigationControl, type MapRef } from "react-map-gl/maplibre";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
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
  Camera,
  Fuel,
  Gauge,
  LocateFixed,
  Navigation,
  Radio,
  Thermometer,
} from "lucide-react";

interface BusLiveTelemetryMapProps {
  buses: IBusWithCameras[];
  telemetryByBusId: Map<string, IBusTelemetryLatest>;
  isLoading?: boolean;
  onOpenTelemetry: (bus: IBusWithCameras) => void;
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
}: BusLiveTelemetryMapProps) {
  const mapRef = useRef<MapRef | null>(null);
  const hasAutoFittedRef = useRef(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const enrichedBuses = useMemo(() => {
    return buses.map((bus) => {
      const latest = telemetryByBusId.get(bus.id) ?? null;
      const status = getBusTelemetryStatus(latest, nowMs);
      const hasCoords =
        latest?.latitude !== null &&
        latest?.latitude !== undefined &&
        latest?.longitude !== null &&
        latest?.longitude !== undefined &&
        Number.isFinite(latest.latitude) &&
        Number.isFinite(latest.longitude);
      return { bus, latest, status, hasCoords };
    });
  }, [buses, nowMs, telemetryByBusId]);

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

  const mappedBuses = useMemo(() => {
    return enrichedBuses.filter((item) => {
      if (!item.hasCoords) return false;
      if (filter === "all") return true;
      return item.status === filter;
    });
  }, [enrichedBuses, filter]);

  const selectedEntry = useMemo(() => {
    if (mappedBuses.length === 0) return null;
    return (
      mappedBuses.find((item) => item.bus.id === selectedBusId) || mappedBuses[0] || null
    );
  }, [mappedBuses, selectedBusId]);

  const fitFleetBounds = () => {
    if (!mapRef.current || mappedBuses.length === 0) return;
    if (mappedBuses.length === 1) {
      const only = mappedBuses[0].latest!;
      mapRef.current.flyTo({
        center: [only.longitude!, only.latitude!],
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
      const lng = item.latest!.longitude!;
      const lat = item.latest!.latitude!;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    mapRef.current.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 72, maxZoom: 15, duration: 600 }
    );
  };

  useEffect(() => {
    if (hasAutoFittedRef.current || mappedBuses.length === 0) return;
    const timer = window.setTimeout(() => {
      fitFleetBounds();
      hasAutoFittedRef.current = true;
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappedBuses.length]);

  const initialViewState = useMemo(() => {
    const first = mappedBuses[0]?.latest;
    return {
      longitude: first?.longitude ?? 77.5946,
      latitude: first?.latitude ?? 12.9716,
      zoom: first ? 12 : 5,
    };
  }, [mappedBuses]);

  if (!isLoading && enrichedBuses.every((b) => !b.hasCoords)) {
    return (
      <EmptyState
        icon={<Radio className="size-5 text-primary" />}
        title="No Live GPS Coordinates Yet"
        description="Buses appear on the live depot map once their onboard CAN/GPS unit transmits a telemetry packet with latitude and longitude."
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Status filter strip */}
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

      {/* Live Map Container */}
      <div className="relative h-[520px] w-full overflow-hidden rounded-xl border border-border bg-card shadow-surface">
        <OpenFreeMap
          ref={mapRef}
          initialViewState={initialViewState}
          style={{ width: "100%", height: "100%" }}
        >
          <NavigationControl position="top-right" />

          {mappedBuses.map(({ bus, latest, status }) => {
            if (!latest?.latitude || !latest?.longitude) return null;
            const meta = STATUS_BADGE_MAP[status];
            const isSelected = selectedEntry?.bus.id === bus.id;
            const heading = latest.heading_deg ?? 0;

            return (
              <Marker
                key={bus.id}
                longitude={latest.longitude}
                latitude={latest.latitude}
                anchor="center"
                onClick={(e) => {
                  e.originalEvent.stopPropagation();
                  setSelectedBusId(bus.id);
                }}
              >
                <button
                  type="button"
                  className="group flex flex-col items-center gap-1 focus:outline-none"
                  aria-label={`Select bus ${bus.registration_number}`}
                >
                  <div
                    className={`flex size-8 items-center justify-center rounded-full border-2 shadow-md transition-transform ${meta.pinClass} ${
                      isSelected ? "scale-125 ring-2 ring-primary ring-offset-2 ring-offset-background" : "group-hover:scale-110"
                    }`}
                  >
                    <Navigation
                      className="size-3.5"
                      style={{ transform: `rotate(${heading}deg)` }}
                    />
                  </div>
                  <span className="rounded-md border border-border bg-card/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-xs backdrop-blur-xs">
                    {bus.registration_number}
                  </span>
                </button>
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
                    <Bus className="size-4 shrink-0 text-primary" />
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
    </div>
  );
}
