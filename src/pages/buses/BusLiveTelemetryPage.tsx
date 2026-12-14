import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Layer, Marker, NavigationControl, Source, type MapRef } from "react-map-gl/maplibre";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { useAccess } from "@/core/access/useAccess";
import { FEATURES } from "@/core/access/registry";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { useBuses } from "@/features/buses/hooks/useBuses";
import {
  useBusPacketStream,
  useDepotBusLiveTelemetry,
} from "@/features/buses/hooks/useBusLiveTelemetry";
import {
  fetchBusWithCamerasById,
  formatPacketAge,
  getBusTelemetryStatus,
  type BusTelemetryStatus,
} from "@/features/buses/services/busTelemetryService";
import { ROUTES } from "@/navigation/routes";
import { getMapSemanticColors } from "@/lib/theme/mapColors";
import { notify } from "@/core/notifications/notificationService";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
import { AccessRestrictedState, EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { IDepot } from "@/shared/types/depot";
import type {
  IBusCamera,
  IBusTelemetryLatest,
  IBusTelemetryPacket,
  IBusWithCameras,
} from "@/shared/types/bus";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BatteryCharging,
  Bus,
  Camera,
  Compass,
  Copy,
  Crosshair,
  DoorClosed,
  DoorOpen,
  ExternalLink,
  Fuel,
  Gauge,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Power,
  Radio,
  RefreshCw,
  Route,
  Satellite,
  Terminal,
  Thermometer,
  Video,
  VideoOff,
  Warehouse,
  Wifi,
} from "lucide-react";

const STATUS_BADGE_MAP: Record<
  BusTelemetryStatus,
  { label: string; variant: "success" | "info" | "destructive" | "warning" | "secondary" }
> = {
  moving: { label: "Moving", variant: "success" },
  idle: { label: "Idle", variant: "info" },
  fault: { label: "Fault", variant: "destructive" },
  offline: { label: "Offline", variant: "warning" },
  none: { label: "No Signal", variant: "secondary" },
};

type TelemetryTab = "powertrain" | "map" | "cameras" | "inspector";
type ChartMode = "drivetrain" | "thermal_fuel" | "electrical";

const DRIVETRAIN_CHART_CONFIG = {
  speed: { label: "Speed (km/h)", color: "var(--primary)" },
  rpmScaled: { label: "RPM (x100)", color: "var(--info)" },
} satisfies ChartConfig;

const THERMAL_CHART_CONFIG = {
  coolant: { label: "Coolant (°C)", color: "var(--warning)" },
  fuel: { label: "Fuel (%)", color: "var(--success)" },
} satisfies ChartConfig;

const ELECTRICAL_CHART_CONFIG = {
  battery: { label: "Battery (V)", color: "var(--chart-2)" },
} satisfies ChartConfig;

function formatCompassHeading(deg?: number | null): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return "—";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return `${Math.round(deg)}° ${dirs[idx]}`;
}

function formatSignalLabel(rawKey: string): string {
  return rawKey
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

interface RadialArcGaugeProps {
  label: string;
  value: number | null | undefined;
  max: number;
  unit: string;
  decimals?: number;
  toneClass?: string;
}

function RadialArcGauge({
  label,
  value,
  max,
  unit,
  decimals = 0,
  toneClass = "stroke-primary",
}: RadialArcGaugeProps) {
  const hasValue = value !== null && value !== undefined && Number.isFinite(value);
  const clampedPct = hasValue ? Math.max(0, Math.min(1, value / max)) : 0;
  const radius = 68;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clampedPct);
  const pctLabel = hasValue ? `${Math.round(clampedPct * 100)}% of ${max}` : `Max ${max}`;

  return (
    <div className="flex flex-col items-center justify-between rounded-2xl border border-border bg-surface-sunken/80 px-4 py-5 shadow-2xs">
      <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
      </span>

      <svg viewBox="0 0 180 108" className="my-1 h-36 w-52 overflow-visible" aria-label={label}>
        <path
          d="M 22 90 A 68 68 0 0 1 158 90"
          fill="none"
          strokeWidth="12"
          strokeLinecap="round"
          className="stroke-muted"
        />
        <path
          d="M 22 90 A 68 68 0 0 1 158 90"
          fill="none"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
          className={`transition-all duration-500 ${hasValue ? toneClass : "stroke-muted"}`}
        />
        <text
          x="90"
          y="74"
          textAnchor="middle"
          className="fill-foreground font-mono text-[28px] font-extrabold tracking-tight"
        >
          {hasValue ? value.toFixed(decimals) : "—"}
        </text>
        <text
          x="90"
          y="94"
          textAnchor="middle"
          className="fill-muted-foreground text-[11px] font-semibold"
        >
          {unit}
        </text>
        <text
          x="22"
          y="106"
          textAnchor="middle"
          className="fill-muted-foreground font-mono text-[9px]"
        >
          0
        </text>
        <text
          x="158"
          y="106"
          textAnchor="middle"
          className="fill-muted-foreground font-mono text-[9px]"
        >
          {max}
        </text>
      </svg>

      <span className="rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
        {pctLabel}
      </span>
    </div>
  );
}

function CameraStreamPanelCard({
  camera,
  expanded,
  onToggleExpand,
}: {
  camera: IBusCamera;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const [mediaError, setMediaError] = useState(false);

  const copyValue = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      notify.info(`Copied ${label}`);
    } catch {
      notify.error("Failed to copy");
    }
  };

  const protocol = camera.stream_protocol || "hls";
  const streamUrl = camera.stream_url?.trim() || "";
  const statusVariant =
    camera.stream_status === "online"
      ? "success"
      : camera.stream_status === "offline"
        ? "destructive"
        : "secondary";

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs ${
        expanded ? "col-span-full ring-2 ring-primary/40" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-sunken px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Camera className="size-4 shrink-0 text-primary" />
          <span className="truncate text-xs font-semibold text-foreground">
            {camera.label || `Camera (${camera.camera_ip})`}
          </span>
          {streamUrl && (
            <Badge variant="outline" className="font-mono text-[10px] uppercase">
              {protocol}
            </Badge>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Badge variant={statusVariant} className="text-[10px] capitalize">
            {camera.stream_status || "unknown"}
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onToggleExpand}
            aria-label={expanded ? "Restore camera size" : "Expand camera"}
          >
            {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
          {streamUrl && (
            <a
              href={streamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex size-6 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
              title="Open stream URL in new tab"
            >
              <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      </div>

      {streamUrl && !mediaError ? (
        <div
          className={`relative w-full bg-surface-sunken ${
            expanded ? "h-[520px]" : "aspect-video"
          }`}
        >
          {protocol === "mjpeg" ? (
            <img
              src={streamUrl}
              alt={camera.label || camera.camera_ip}
              className="h-full w-full object-contain"
              onError={() => setMediaError(true)}
            />
          ) : protocol === "webrtc" || protocol === "iframe" ? (
            <iframe
              src={streamUrl}
              title={camera.label || camera.camera_ip}
              className="h-full w-full border-0"
              allow="autoplay; fullscreen; picture-in-picture"
              onError={() => setMediaError(true)}
            />
          ) : (
            <video
              src={streamUrl}
              controls
              autoPlay
              muted
              playsInline
              className="h-full w-full object-contain"
              onError={() => setMediaError(true)}
            />
          )}
        </div>
      ) : (
        <div className="flex min-h-[240px] flex-1 flex-col items-center justify-center gap-2.5 bg-surface-sunken px-4 py-8 text-center">
          <VideoOff className="size-7 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-xs font-medium text-foreground">
              {mediaError
                ? "Stream could not be decoded in this browser"
                : "No web stream URL configured"}
            </p>
            <p className="max-w-sm text-[11px] text-muted-foreground">
              {mediaError
                ? "HLS streams play natively in Safari or via an HTTPS WebRTC/iframe gateway URL."
                : "Edit this bus in Bus Registry to attach an HLS (.m3u8), MJPEG, or WebRTC stream URL."}
            </p>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <span className="rounded-md border border-border bg-card px-2.5 py-1 font-mono text-foreground">
              LAN IP: {camera.camera_ip}
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => copyValue(camera.camera_ip, "Camera IP")}
            >
              <Copy className="size-3" data-icon="inline-start" />
              Copy IP
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3.5 py-2 text-[11px] text-muted-foreground">
        <span className="font-mono">IP: {camera.camera_ip}</span>
        <span>
          {[camera.maker, camera.serial_number ? `SN: ${camera.serial_number}` : null]
            .filter(Boolean)
            .join(" • ") || "Onboard Camera"}
        </span>
      </div>
    </div>
  );
}

export function BusLiveTelemetryPage() {
  const { busId } = useParams<{ busId?: string }>();
  const navigate = useNavigate();
  const { user, hasFeature, isSuperAdmin } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const { selectedDepot, setSelectedDepot } = useDepotStore();

  const canUseITMS = isSuperAdmin || hasFeature(FEATURES.ITMS);
  const activeOrgId =
    selectedOrganization?.id || user?.organization_id || user?.organization?.id;

  const mapRef = useRef<MapRef | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<TelemetryTab>("powertrain");
  const [followBus, setFollowBus] = useState(true);
  const [chartMode, setChartMode] = useState<ChartMode>("drivetrain");
  const [expandedCameraId, setExpandedCameraId] = useState<string | null>(null);
  const [selectedPacketId, setSelectedPacketId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  // Fetch specific bus directly when deep-linked by URL param so its depot_id is always known
  const { data: directBus, isLoading: isDirectBusLoading } = useQuery({
    queryKey: ["bus-detail-with-cameras", busId ?? ""],
    enabled: canUseITMS && Boolean(busId),
    staleTime: 30_000,
    queryFn: () => fetchBusWithCamerasById(busId!),
  });

  const resolvedOrgId = (directBus?.organization_id || activeOrgId) ?? undefined;
  const resolvedDepotId =
    (directBus?.depot_id || selectedDepot?.id || user?.depot?.id || user?.depot_id) ??
    undefined;

  const { data: resolvedDepotList } = depotCrud.useList({
    filters: { id: resolvedDepotId || "" },
    skip: !resolvedDepotId,
  });
  const resolvedDepotData = (resolvedDepotList?.data?.[0] as IDepot | undefined) ?? null;
  const depotInfo = resolvedDepotData || selectedDepot || null;

  const {
    buses: depotBuses,
    isLoading: isDepotBusesLoading,
    refetch: refetchDepotBuses,
  } = useBuses(resolvedDepotId, resolvedOrgId);

  const selectableBuses = useMemo<IBusWithCameras[]>(() => {
    if (!directBus) return depotBuses;
    if (depotBuses.some((b) => b.id === directBus.id)) return depotBuses;
    return [directBus, ...depotBuses];
  }, [depotBuses, directBus]);

  const activeBus = useMemo<IBusWithCameras | null>(() => {
    if (selectableBuses.length === 0) return directBus ?? null;
    if (busId) {
      return selectableBuses.find((b) => b.id === busId) || directBus || selectableBuses[0];
    }
    return selectableBuses[0] ?? null;
  }, [busId, directBus, selectableBuses]);

  useEffect(() => {
    if (resolvedDepotData && selectedDepot?.id !== resolvedDepotData.id) {
      setSelectedDepot(resolvedDepotData);
    }
  }, [resolvedDepotData, selectedDepot?.id, setSelectedDepot]);

  const {
    telemetryByBusId,
    refetch: refetchDepotTelemetry,
  } = useDepotBusLiveTelemetry({
    depotId: resolvedDepotId,
    organizationId: resolvedOrgId,
    enabled: canUseITMS && Boolean(resolvedDepotId),
  });

  const {
    packets,
    isLoading: isPacketsLoading,
    refetch: refetchPackets,
  } = useBusPacketStream(activeBus?.id, canUseITMS && Boolean(activeBus?.id));

  const latestFromDepot = activeBus ? telemetryByBusId.get(activeBus.id) ?? null : null;

  const activeTelemetry: IBusTelemetryLatest | IBusTelemetryPacket | null = useMemo(() => {
    if (packets.length > 0) {
      const newestPacket = packets[0];
      if (!latestFromDepot?.recorded_at) return newestPacket;
      return new Date(newestPacket.recorded_at).getTime() >=
        new Date(latestFromDepot.recorded_at).getTime()
        ? newestPacket
        : latestFromDepot;
    }
    return latestFromDepot;
  }, [latestFromDepot, packets]);

  const status = getBusTelemetryStatus(
    activeTelemetry as IBusTelemetryLatest | null,
    nowMs
  );
  const badgeMeta = STATUS_BADGE_MAP[status];

  const hasCoords =
    activeTelemetry?.latitude !== null &&
    activeTelemetry?.latitude !== undefined &&
    activeTelemetry?.longitude !== null &&
    activeTelemetry?.longitude !== undefined &&
    Number.isFinite(activeTelemetry.latitude) &&
    Number.isFinite(activeTelemetry.longitude);

  useEffect(() => {
    if (activeTab !== "map" || !followBus || !hasCoords || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [activeTelemetry!.longitude!, activeTelemetry!.latitude!],
      zoom: 14.5,
      duration: 700,
    });
  }, [activeTab, activeTelemetry, followBus, hasCoords]);

  const trailGeoJson = useMemo(() => {
    const coords = [...packets]
      .reverse()
      .filter(
        (p) =>
          p.latitude !== null &&
          p.latitude !== undefined &&
          p.longitude !== null &&
          p.longitude !== undefined
      )
      .map((p) => [p.longitude!, p.latitude!]);

    if (coords.length < 2) return null;
    return {
      type: "Feature" as const,
      geometry: {
        type: "LineString" as const,
        coordinates: coords,
      },
      properties: {},
    };
  }, [packets]);

  const waypointGeoJson = useMemo(() => {
    const features = [...packets]
      .filter(
        (p) =>
          p.latitude !== null &&
          p.latitude !== undefined &&
          p.longitude !== null &&
          p.longitude !== undefined
      )
      .map((p) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [p.longitude!, p.latitude!],
        },
        properties: { id: p.id },
      }));

    if (features.length === 0) return null;
    return {
      type: "FeatureCollection" as const,
      features,
    };
  }, [packets]);

  const mapColors = useMemo(() => getMapSemanticColors(), []);

  const fitTrailBounds = useCallback(() => {
    if (!mapRef.current) return;
    const valid = packets.filter(
      (p) =>
        p.latitude !== null &&
        p.latitude !== undefined &&
        p.longitude !== null &&
        p.longitude !== undefined
    );
    if (valid.length === 0 && hasCoords) {
      mapRef.current.flyTo({
        center: [activeTelemetry!.longitude!, activeTelemetry!.latitude!],
        zoom: 14.5,
        duration: 600,
      });
      return;
    }
    if (valid.length === 1) {
      mapRef.current.flyTo({
        center: [valid[0].longitude!, valid[0].latitude!],
        zoom: 14.5,
        duration: 600,
      });
      return;
    }
    if (valid.length < 2) return;

    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (const p of valid) {
      if (p.longitude! < minLng) minLng = p.longitude!;
      if (p.longitude! > maxLng) maxLng = p.longitude!;
      if (p.latitude! < minLat) minLat = p.latitude!;
      if (p.latitude! > maxLat) maxLat = p.latitude!;
    }

    setFollowBus(false);
    mapRef.current.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: 56, maxZoom: 16, duration: 650 }
    );
  }, [activeTelemetry, hasCoords, packets]);

  const chartData = useMemo(() => {
    return [...packets]
      .reverse()
      .slice(-30)
      .map((p) => ({
        time: new Date(p.recorded_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
        speed: p.speed_kmh != null ? Number(p.speed_kmh.toFixed(1)) : 0,
        rpmScaled: p.engine_rpm != null ? Number((p.engine_rpm / 100).toFixed(1)) : 0,
        coolant: p.coolant_temp_c != null ? Number(p.coolant_temp_c.toFixed(1)) : 0,
        fuel: p.fuel_level_pct != null ? Number(p.fuel_level_pct.toFixed(1)) : 0,
        battery: p.battery_voltage != null ? Number(p.battery_voltage.toFixed(2)) : 0,
      }));
  }, [packets]);

  const busDropdownItems = useMemo(() => {
    return selectableBuses.map((b) => ({
      value: b.id,
      label: b.device_id
        ? `${b.registration_number} (${b.device_id})`
        : b.registration_number,
    }));
  }, [selectableBuses]);

  const busLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of busDropdownItems) {
      map.set(item.value, item.label);
    }
    return map;
  }, [busDropdownItems]);

  const inspectedPacket = useMemo(() => {
    if (packets.length === 0) return null;
    return packets.find((p) => p.id === selectedPacketId) || packets[0];
  }, [packets, selectedPacketId]);

  const handleRefreshAll = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        refetchDepotBuses(),
        refetchDepotTelemetry(),
        refetchPackets(),
      ]);
      notify.success("Live CAN & GPS telemetry refreshed");
    } catch {
      notify.error("Failed to refresh telemetry stream");
    } finally {
      setIsRefreshing(false);
    }
  };

  const copyPacketJson = async (pkt: IBusTelemetryPacket) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(pkt, null, 2));
      notify.info("Copied packet JSON to clipboard");
    } catch {
      notify.error("Failed to copy packet JSON");
    }
  };

  if (!canUseITMS) {
    return (
      <PageContainer className="max-w-none">
        <div className="flex min-h-[380px] items-center justify-center">
          <AccessRestrictedState className="w-full max-w-md" />
        </div>
      </PageContainer>
    );
  }

  const cameras = activeBus?.bus_cameras || [];
  const canPayloadEntries = Object.entries(activeTelemetry?.can_payload || {});
  const isPageBooting =
    (isDirectBusLoading || isDepotBusesLoading) && !activeBus;

  const fuelPct = activeTelemetry?.fuel_level_pct ?? null;
  const coolantC = activeTelemetry?.coolant_temp_c ?? null;
  const batteryV = activeTelemetry?.battery_voltage ?? null;
  const batteryPct =
    batteryV !== null ? Math.max(0, Math.min(100, ((batteryV - 20) / 10) * 100)) : 0;

  return (
    <PageContainer className="max-w-none space-y-4">
      <PageHeader
        title="Live Bus Telemetry & Streams"
        icon={<Activity />}
        description={
          activeBus
            ? `Real-time CAN bus diagnostics, GPS tracking, and onboard cameras for ${activeBus.registration_number}${
                depotInfo?.name ? ` — ${depotInfo.name}` : ""
              }.`
            : "Real-time CAN bus diagnostics, GPS tracking, and onboard camera streams."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate(ROUTES.BUSES)}
            >
              <ArrowLeft data-icon="inline-start" />
              Back to Bus Registry
            </Button>
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={() => void handleRefreshAll()}
              disabled={isRefreshing}
            >
              <RefreshCw
                data-icon="inline-start"
                className={isRefreshing ? "animate-spin" : ""}
              />
              Refresh Stream
            </Button>
          </div>
        }
      />

      {/* Persistent Bus Switcher + Glanceable KPI Bar */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-full sm:w-[300px]">
              <Select
                value={activeBus?.id ?? ""}
                onValueChange={(nextId) => {
                  if (!nextId || nextId === activeBus?.id) return;
                  setSelectedPacketId(null);
                  setExpandedCameraId(null);
                  navigate(`/home/buses/${nextId}/telemetry`);
                }}
                items={busDropdownItems}
                disabled={selectableBuses.length === 0}
              >
                <SelectTrigger
                  className="w-full font-mono text-xs"
                  aria-label="Switch bus in same depot"
                >
                  <SelectValue>
                    {(val) =>
                      val ? busLabelMap.get(val) || "Select bus in depot" : "Select bus in depot"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {selectableBuses.map((busItem) => {
                      const itemTelemetry = telemetryByBusId.get(busItem.id);
                      const itemStatus = getBusTelemetryStatus(itemTelemetry, nowMs);
                      const itemBadge = STATUS_BADGE_MAP[itemStatus];

                      return (
                        <SelectItem key={busItem.id} value={busItem.id}>
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="font-mono font-semibold">
                              {busItem.registration_number}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {itemBadge.label}
                            </span>
                          </div>
                        </SelectItem>
                      );
                    })}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            {depotInfo?.name && (
              <Badge variant="outline" className="gap-1.5 py-1 text-xs">
                <Warehouse className="size-3.5 text-muted-foreground" />
                <span>{depotInfo.name}</span>
                <span className="text-muted-foreground">
                  ({selectableBuses.length} buses)
                </span>
              </Badge>
            )}
          </div>

          {activeBus && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={badgeMeta.variant} className="gap-1.5">
                <Radio className="size-3" />
                <span>{badgeMeta.label}</span>
              </Badge>

              {activeBus.device_id && (
                <Badge variant="outline" className="font-mono text-xs">
                  OBU: {activeBus.device_id}
                </Badge>
              )}

              {activeBus.wifi_ip && (
                <Badge variant="outline" className="gap-1 font-mono text-xs">
                  <Wifi className="size-3 text-success" />
                  <span>{activeBus.wifi_ip}</span>
                </Badge>
              )}

              <Badge variant="secondary" className="gap-1.5 text-xs tabular-nums">
                <Activity className="size-3 text-primary" />
                <span>{formatPacketAge(activeTelemetry?.recorded_at, nowMs)}</span>
              </Badge>
            </div>
          )}
        </div>

        {/* Always-visible Large Hero Telemetry KPI Cards */}
        {activeBus && (
          <div className="grid grid-cols-1 gap-3 border-t border-border/70 pt-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {/* Speed Card */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-sunken/70 p-4 shadow-2xs transition-colors hover:border-brand-border/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Road Speed
                </span>
                <div className="flex size-9 items-center justify-center rounded-lg border border-brand-border bg-brand-subtle text-brand-subtle-foreground">
                  <Gauge className="size-4.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-3xl">
                  {activeTelemetry?.speed_kmh != null
                    ? activeTelemetry.speed_kmh.toFixed(1)
                    : "—"}
                </span>
                <span className="text-xs font-medium text-muted-foreground">km/h</span>
              </div>
              <Progress
                value={
                  activeTelemetry?.speed_kmh != null
                    ? Math.min(100, (activeTelemetry.speed_kmh / 120) * 100)
                    : 0
                }
                className="[&_[data-slot=progress-track]]:h-1.5"
              />
            </div>

            {/* Engine RPM Card */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-sunken/70 p-4 shadow-2xs transition-colors hover:border-info/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Engine RPM
                </span>
                <div className="flex size-9 items-center justify-center rounded-lg border border-info/30 bg-info-subtle text-info-subtle-foreground">
                  <Activity className="size-4.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-3xl">
                  {activeTelemetry?.engine_rpm ?? "—"}
                </span>
                <span className="text-xs font-medium text-muted-foreground">RPM</span>
              </div>
              <Progress
                value={
                  activeTelemetry?.engine_rpm != null
                    ? Math.min(100, (activeTelemetry.engine_rpm / 4000) * 100)
                    : 0
                }
                className="[&_[data-slot=progress-track]]:h-1.5"
              />
            </div>

            {/* Fuel Level Card */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-sunken/70 p-4 shadow-2xs transition-colors hover:border-success/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Fuel Tank
                </span>
                <div className="flex size-9 items-center justify-center rounded-lg border border-success/30 bg-success-subtle text-success-subtle-foreground">
                  <Fuel className="size-4.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-3xl">
                  {fuelPct != null ? Math.round(fuelPct) : "—"}
                </span>
                <span className="text-xs font-medium text-muted-foreground">%</span>
              </div>
              <Progress
                value={fuelPct ?? 0}
                className="[&_[data-slot=progress-track]]:h-1.5"
              />
            </div>

            {/* Coolant Temperature Card */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-sunken/70 p-4 shadow-2xs transition-colors hover:border-warning/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Coolant Temp
                </span>
                <div className="flex size-9 items-center justify-center rounded-lg border border-warning/30 bg-warning-subtle text-warning-subtle-foreground">
                  <Thermometer className="size-4.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-3xl">
                  {coolantC != null ? coolantC.toFixed(1) : "—"}
                </span>
                <span className="text-xs font-medium text-muted-foreground">°C</span>
              </div>
              <Progress
                value={coolantC != null ? Math.min(100, (coolantC / 120) * 100) : 0}
                className="[&_[data-slot=progress-track]]:h-1.5"
              />
            </div>

            {/* Battery Bus Card */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-sunken/70 p-4 shadow-2xs transition-colors hover:border-brand-border/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Battery Bus
                </span>
                <div className="flex size-9 items-center justify-center rounded-lg border border-brand-border bg-brand-subtle text-brand-subtle-foreground">
                  <BatteryCharging className="size-4.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-3xl">
                  {batteryV != null ? batteryV.toFixed(1) : "—"}
                </span>
                <span className="text-xs font-medium text-muted-foreground">V</span>
              </div>
              <Progress
                value={batteryPct}
                className="[&_[data-slot=progress-track]]:h-1.5"
              />
            </div>

            {/* DTC Diagnostics Card */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-sunken/70 p-4 shadow-2xs transition-colors hover:border-warning/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  DTC Faults
                </span>
                <div
                  className={`flex size-9 items-center justify-center rounded-lg border ${
                    (activeTelemetry?.dtc_codes?.length ?? 0) > 0
                      ? "border-destructive/30 bg-destructive-subtle text-destructive-subtle-foreground"
                      : "border-success/30 bg-success-subtle text-success-subtle-foreground"
                  }`}
                >
                  <AlertTriangle className="size-4.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-3xl">
                  {activeTelemetry ? activeTelemetry.dtc_codes?.length ?? 0 : "—"}
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {(activeTelemetry?.dtc_codes?.length ?? 0) === 1 ? "code" : "codes"}
                </span>
              </div>
              <div className="truncate text-[11px] font-medium text-muted-foreground">
                {(activeTelemetry?.dtc_codes?.length ?? 0) > 0
                  ? (activeTelemetry?.dtc_codes ?? []).join(", ")
                  : "All ECUs healthy"}
              </div>
            </div>
          </div>
        )}
      </div>

      {isPageBooting ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : !activeBus ? (
        <EmptyState
          icon={<Bus className="size-5 text-primary" />}
          title="No Bus Selected or Available"
          description="Register a bus under the selected depot in Bus Registry to inspect its live CAN telemetry, GPS location, and camera streams."
          action={
            <Button size="sm" onClick={() => navigate(ROUTES.BUSES)}>
              Go to Bus Registry
            </Button>
          }
        />
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as TelemetryTab)}
          className="space-y-4"
        >
          <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
            <TabsTrigger value="powertrain" className="gap-1.5 px-3">
              <Gauge className="size-3.5" />
              <span>Powertrain &amp; CAN</span>
            </TabsTrigger>
            <TabsTrigger value="map" className="gap-1.5 px-3">
              <MapIcon className="size-3.5" />
              <span>GPS Live Map</span>
            </TabsTrigger>
            <TabsTrigger value="cameras" className="gap-1.5 px-3">
              <Video className="size-3.5" />
              <span>Cameras Live Feed ({cameras.length})</span>
            </TabsTrigger>
            <TabsTrigger value="inspector" className="gap-1.5 px-3">
              <Terminal className="size-3.5" />
              <span>Stream Inspector ({packets.length})</span>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Powertrain, Subsystems & Time-Series Charts (Max Space) */}
          <TabsContent value="powertrain" className="mt-0 space-y-4">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Left 5 columns: Arc Gauges + Vehicle Subsystems */}
              <div className="space-y-4 xl:col-span-5">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <Gauge className="size-4 text-primary" />
                          Powertrain &amp; Kinematics
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Velocity, engine load, compass heading, and GPS fix
                        </CardDescription>
                      </div>
                      <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                        Seq #{activeTelemetry?.packet_seq ?? "—"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <RadialArcGauge
                        label="Road Speed"
                        value={activeTelemetry?.speed_kmh}
                        max={120}
                        unit="km/h"
                        decimals={1}
                        toneClass="stroke-primary"
                      />
                      <RadialArcGauge
                        label="Engine RPM"
                        value={activeTelemetry?.engine_rpm}
                        max={4000}
                        unit="RPM"
                        decimals={0}
                        toneClass={
                          (activeTelemetry?.engine_rpm ?? 0) >= 3000
                            ? "stroke-warning"
                            : "stroke-info"
                        }
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="flex items-center justify-between rounded-xl border border-border bg-surface-sunken px-3.5 py-3">
                        <span className="flex items-center gap-2 text-muted-foreground">
                          <Compass className="size-4 text-primary" />
                          Heading
                        </span>
                        <span className="font-mono text-sm font-bold text-foreground">
                          {formatCompassHeading(activeTelemetry?.heading_deg)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-border bg-surface-sunken px-3.5 py-3">
                        <span className="flex items-center gap-2 text-muted-foreground">
                          <Satellite className="size-4 text-primary" />
                          Satellites
                        </span>
                        <span className="font-mono text-sm font-bold text-foreground">
                          {activeTelemetry?.satellites ?? "—"}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <BatteryCharging className="size-4 text-primary" />
                      Subsystems, Electrical &amp; Faults
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Fuel level, coolant temperature, 24V bus, doors, and DTC diagnostics
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Fuel className="size-3.5 text-primary" />
                          Fuel Level
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {fuelPct !== null ? `${Math.round(fuelPct)}%` : "—"}
                        </span>
                      </div>
                      <Progress
                        value={fuelPct ?? 0}
                        className="[&_[data-slot=progress-track]]:h-2"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Thermometer className="size-3.5 text-primary" />
                          Coolant Temp
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {coolantC !== null ? `${coolantC.toFixed(1)} °C` : "—"}
                        </span>
                      </div>
                      <Progress
                        value={coolantC !== null ? Math.min(100, (coolantC / 120) * 100) : 0}
                        className="[&_[data-slot=progress-track]]:h-2"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <BatteryCharging className="size-3.5 text-primary" />
                          Battery Bus
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {batteryV !== null ? `${batteryV.toFixed(1)} V` : "—"}
                        </span>
                      </div>
                      <Progress
                        value={batteryPct}
                        className="[&_[data-slot=progress-track]]:h-2"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                      <div className="rounded-lg border border-border bg-surface-sunken px-2.5 py-2">
                        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Power className="size-3" />
                          Ignition
                        </span>
                        <p className="mt-0.5 font-mono font-bold text-foreground">
                          {activeTelemetry?.ignition_on === true
                            ? "ON"
                            : activeTelemetry?.ignition_on === false
                              ? "OFF"
                              : "—"}
                        </p>
                      </div>

                      <div className="rounded-lg border border-border bg-surface-sunken px-2.5 py-2">
                        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                          {activeTelemetry?.door_open ? (
                            <DoorOpen className="size-3 text-warning" />
                          ) : (
                            <DoorClosed className="size-3" />
                          )}
                          Door
                        </span>
                        <p className="mt-0.5 font-mono font-bold text-foreground">
                          {activeTelemetry?.door_open === true
                            ? "Open"
                            : activeTelemetry?.door_open === false
                              ? "Closed"
                              : "—"}
                        </p>
                      </div>

                      <div className="rounded-lg border border-border bg-surface-sunken px-2.5 py-2">
                        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Route className="size-3" />
                          Odometer
                        </span>
                        <p className="mt-0.5 truncate font-mono font-bold tabular-nums text-foreground">
                          {activeTelemetry?.odometer_km != null
                            ? `${Math.round(activeTelemetry.odometer_km).toLocaleString()} km`
                            : "—"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-xs">
                      <span className="flex items-center gap-1.5 font-medium text-foreground">
                        <AlertTriangle className="size-3.5 text-warning" />
                        Active DTC Codes
                      </span>
                      {(activeTelemetry?.dtc_codes?.length ?? 0) > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {(activeTelemetry?.dtc_codes ?? []).map((code) => (
                            <Badge key={code} variant="destructive" className="font-mono text-[10px]">
                              {code}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <Badge variant="success" className="text-[10px]">
                          Healthy (0 DTC)
                        </Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Right 7 columns: Large Recharts CAN Timeline + Decoded Extended CAN Signals */}
              <div className="space-y-4 xl:col-span-7">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <Activity className="size-4 text-primary" />
                          Live CAN Time-Series Analytics
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Plotting the latest {chartData.length} real-time telemetry packets
                        </CardDescription>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: "drivetrain", label: "Speed & RPM" },
                            { id: "thermal_fuel", label: "Coolant & Fuel" },
                            { id: "electrical", label: "Battery Bus" },
                          ] as const
                        ).map((tab) => (
                          <Button
                            key={tab.id}
                            type="button"
                            size="xs"
                            variant={chartMode === tab.id ? "default" : "outline"}
                            onClick={() => setChartMode(tab.id)}
                          >
                            {tab.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {chartData.length < 2 ? (
                      <div className="flex h-[320px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-sunken px-4 text-center">
                        <Activity className="mb-2 size-6 text-muted-foreground" />
                        <p className="text-xs font-medium text-foreground">
                          Waiting for trend samples
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          At least 2 CAN packets are needed to plot the live time-series chart.
                        </p>
                      </div>
                    ) : chartMode === "drivetrain" ? (
                      <ChartContainer config={DRIVETRAIN_CHART_CONFIG} className="h-[320px] w-full">
                        <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid vertical={false} strokeDasharray="3 3" />
                          <XAxis
                            dataKey="time"
                            tickLine={false}
                            axisLine={false}
                            minTickGap={24}
                            fontSize={11}
                          />
                          <YAxis tickLine={false} axisLine={false} fontSize={11} />
                          <ChartTooltip content={<ChartTooltipContent />} />
                          <Area
                            type="monotone"
                            dataKey="speed"
                            stroke="var(--primary)"
                            fill="var(--primary)"
                            fillOpacity={0.18}
                            strokeWidth={2}
                          />
                          <Area
                            type="monotone"
                            dataKey="rpmScaled"
                            stroke="var(--info)"
                            fill="var(--info)"
                            fillOpacity={0.12}
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ChartContainer>
                    ) : chartMode === "thermal_fuel" ? (
                      <ChartContainer config={THERMAL_CHART_CONFIG} className="h-[320px] w-full">
                        <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid vertical={false} strokeDasharray="3 3" />
                          <XAxis
                            dataKey="time"
                            tickLine={false}
                            axisLine={false}
                            minTickGap={24}
                            fontSize={11}
                          />
                          <YAxis tickLine={false} axisLine={false} fontSize={11} />
                          <ChartTooltip content={<ChartTooltipContent />} />
                          <Area
                            type="monotone"
                            dataKey="coolant"
                            stroke="var(--warning)"
                            fill="var(--warning)"
                            fillOpacity={0.18}
                            strokeWidth={2}
                          />
                          <Area
                            type="monotone"
                            dataKey="fuel"
                            stroke="var(--success)"
                            fill="var(--success)"
                            fillOpacity={0.14}
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ChartContainer>
                    ) : (
                      <ChartContainer config={ELECTRICAL_CHART_CONFIG} className="h-[320px] w-full">
                        <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                          <CartesianGrid vertical={false} strokeDasharray="3 3" />
                          <XAxis
                            dataKey="time"
                            tickLine={false}
                            axisLine={false}
                            minTickGap={24}
                            fontSize={11}
                          />
                          <YAxis
                            domain={["auto", "auto"]}
                            tickLine={false}
                            axisLine={false}
                            fontSize={11}
                          />
                          <ChartTooltip content={<ChartTooltipContent />} />
                          <Area
                            type="monotone"
                            dataKey="battery"
                            stroke="var(--chart-2)"
                            fill="var(--chart-2)"
                            fillOpacity={0.2}
                            strokeWidth={2}
                          />
                        </AreaChart>
                      </ChartContainer>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Decoded Extended CAN Signals</CardTitle>
                    <CardDescription className="text-xs">
                      Additional CAN frame signals parsed from the latest packet (`can_payload`)
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {canPayloadEntries.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border bg-surface-sunken px-4 py-8 text-center text-xs text-muted-foreground">
                        No extended CAN signals in the current packet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                        {canPayloadEntries.map(([key, val]) => (
                          <div
                            key={key}
                            className="rounded-lg border border-border bg-surface-sunken px-3 py-2.5"
                          >
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {formatSignalLabel(key)}
                            </span>
                            <span className="mt-0.5 block truncate font-mono text-sm font-bold text-foreground">
                              {typeof val === "object" ? JSON.stringify(val) : String(val)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          {/* TAB 2: Full-Viewport Live GPS Map */}
          <TabsContent value="map" className="mt-0">
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border bg-surface-sunken/60 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <MapPin className="size-4 text-primary" />
                      Live GPS Position &amp; Route Breadcrumb Trail
                    </CardTitle>
                    <CardDescription className="font-mono text-xs tabular-nums">
                      {hasCoords
                        ? `${activeTelemetry!.latitude!.toFixed(5)}, ${activeTelemetry!.longitude!.toFixed(5)} • Heading: ${formatCompassHeading(activeTelemetry?.heading_deg)} • Satellites: ${activeTelemetry?.satellites ?? "—"}`
                        : "Waiting for GPS coordinates"}
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="xs"
                      variant={followBus ? "default" : "outline"}
                      onClick={() => setFollowBus((v) => !v)}
                      disabled={!hasCoords}
                    >
                      <Crosshair className="size-3.5" data-icon="inline-start" />
                      {followBus ? "Following Bus" : "Follow Bus"}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={fitTrailBounds}
                      disabled={!hasCoords && packets.length === 0}
                    >
                      <LocateFixed className="size-3.5" data-icon="inline-start" />
                      Fit Trail ({packets.filter((p) => p.latitude != null).length} pts)
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <div className="relative h-[calc(100vh-330px)] min-h-[520px] w-full">
                {hasCoords ? (
                  <OpenFreeMap
                    ref={mapRef}
                    initialViewState={{
                      longitude: activeTelemetry!.longitude!,
                      latitude: activeTelemetry!.latitude!,
                      zoom: 14.5,
                    }}
                    style={{ width: "100%", height: "100%" }}
                  >
                    <NavigationControl position="top-right" />

                    {trailGeoJson && (
                      <Source id="bus-live-trail" type="geojson" data={trailGeoJson}>
                        <Layer
                          id="bus-live-trail-line"
                          type="line"
                          paint={{
                            "line-color": mapColors.primary,
                            "line-width": 4,
                            "line-opacity": 0.85,
                          }}
                        />
                      </Source>
                    )}

                    {waypointGeoJson && (
                      <Source id="bus-live-waypoints" type="geojson" data={waypointGeoJson}>
                        <Layer
                          id="bus-live-waypoint-dots"
                          type="circle"
                          paint={{
                            "circle-radius": 4,
                            "circle-color": mapColors.info,
                            "circle-stroke-width": 1.5,
                            "circle-stroke-color": mapColors.background,
                          }}
                        />
                      </Source>
                    )}

                    <Marker
                      longitude={activeTelemetry!.longitude!}
                      latitude={activeTelemetry!.latitude!}
                      anchor="center"
                    >
                      <div className="flex flex-col items-center gap-1">
                        <div className="flex size-11 items-center justify-center rounded-full border-2 border-primary-foreground bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/25">
                          <Navigation
                            className="size-4"
                            style={{
                              transform: `rotate(${activeTelemetry?.heading_deg ?? 0}deg)`,
                            }}
                          />
                        </div>
                        <span className="rounded-md border border-border bg-card/95 px-2 py-0.5 font-mono text-[11px] font-bold text-foreground shadow-xs">
                          {activeBus.registration_number}
                        </span>
                      </div>
                    </Marker>
                  </OpenFreeMap>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 bg-surface-sunken px-6 text-center">
                    <MapPin className="size-8 text-muted-foreground" />
                    <p className="text-sm font-medium text-foreground">
                      No GPS Lock Received Yet
                    </p>
                    <p className="max-w-sm text-xs text-muted-foreground">
                      As soon as {activeBus.registration_number} transmits latitude &amp; longitude in a packet, its live marker and recent route trail will plot here automatically.
                    </p>
                  </div>
                )}
              </div>
            </Card>
          </TabsContent>

          {/* TAB 3: Full-Space Multi-Camera Video Wall */}
          <TabsContent value="cameras" className="mt-0">
            <Card>
              <CardHeader className="border-b border-border bg-surface-sunken/60 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Video className="size-4 text-primary" />
                      Onboard Camera Live Feeds — {activeBus.registration_number}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {cameras.length} camera(s) registered • Expand any camera for full-width cinema inspection
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {cameras.filter((c) => Boolean(c.stream_url)).length} Active Stream URL(s)
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                {cameras.length === 0 ? (
                  <div className="flex min-h-[360px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-sunken px-4 py-12 text-center">
                    <Camera className="size-8 text-muted-foreground" />
                    <p className="text-sm font-medium text-foreground">
                      No Cameras Attached to {activeBus.registration_number}
                    </p>
                    <p className="max-w-sm text-xs text-muted-foreground">
                      Edit this bus in Bus Registry to attach onboard camera IPs and HLS/MJPEG/WebRTC stream URLs.
                    </p>
                  </div>
                ) : (
                  <div
                    className={`grid grid-cols-1 gap-4 ${
                      cameras.length > 1 ? "md:grid-cols-2" : ""
                    }`}
                  >
                    {cameras.map((cam) => (
                      <CameraStreamPanelCard
                        key={cam.id}
                        camera={cam}
                        expanded={expandedCameraId === cam.id}
                        onToggleExpand={() =>
                          setExpandedCameraId((prev) => (prev === cam.id ? null : cam.id))
                        }
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Full-Space Stream & Packet Inspector */}
          <TabsContent value="inspector" className="mt-0">
            <Card>
              <CardHeader className="border-b border-border bg-surface-sunken/60 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Terminal className="size-4 text-primary" />
                      Real-Time CAN Packet Stream &amp; Raw Payload Inspector
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Live append-only packets from `bus_telemetry_packets` — click any packet to inspect full CAN &amp; GPS data
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono text-xs">
                      {packets.length} buffered packets
                    </Badge>
                    {inspectedPacket && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => void copyPacketJson(inspectedPacket)}
                      >
                        <Copy className="size-3.5" data-icon="inline-start" />
                        Copy JSON
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                {isPacketsLoading ? (
                  <div className="space-y-2.5">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : packets.length === 0 ? (
                  <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken px-4 py-12 text-center text-xs text-muted-foreground">
                    No packets recorded yet for {activeBus.registration_number}. New packets pushed to Supabase will stream here live.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="max-h-[calc(100vh-370px)] min-h-[420px] space-y-2 overflow-y-auto pr-1 lg:col-span-5">
                      {packets.map((pkt) => {
                        const isSelected = inspectedPacket?.id === pkt.id;
                        return (
                          <button
                            key={pkt.id}
                            type="button"
                            onClick={() => setSelectedPacketId(pkt.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors ${
                              isSelected
                                ? "border-brand-border bg-brand-subtle text-brand-subtle-foreground"
                                : "border-border bg-card hover:bg-surface-hover"
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <span className="block font-mono text-xs font-semibold">
                                {pkt.packet_seq != null ? `#${pkt.packet_seq} • ` : ""}
                                {new Date(pkt.recorded_at).toLocaleTimeString()}
                              </span>
                              <span className="block truncate font-mono text-[11px] text-muted-foreground">
                                {pkt.speed_kmh != null ? `${pkt.speed_kmh.toFixed(1)} km/h` : "—"} •{" "}
                                {pkt.engine_rpm != null ? `${pkt.engine_rpm} RPM` : "—"} • Fuel:{" "}
                                {pkt.fuel_level_pct != null ? `${Math.round(pkt.fuel_level_pct)}%` : "—"} •{" "}
                                {pkt.battery_voltage != null ? `${pkt.battery_voltage.toFixed(1)}V` : "—"}
                              </span>
                            </div>
                            {(pkt.dtc_codes?.length ?? 0) > 0 && (
                              <Badge variant="destructive" className="text-[10px]">
                                {pkt.dtc_codes?.length ?? 0} DTC
                              </Badge>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-col rounded-xl border border-border bg-surface-sunken p-3.5 lg:col-span-7">
                      {inspectedPacket && (
                        <>
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground">
                              Selected Packet Payload (Seq #{inspectedPacket.packet_seq ?? "—"})
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {new Date(inspectedPacket.recorded_at).toISOString()}
                            </span>
                          </div>
                          <pre className="max-h-[calc(100vh-430px)] min-h-[360px] flex-1 overflow-auto rounded-lg border border-border bg-card p-3 font-mono text-xs leading-relaxed text-foreground">
                            {JSON.stringify(
                              {
                                bus_id: inspectedPacket.bus_id,
                                device_id: activeBus.device_id ?? null,
                                packet_seq: inspectedPacket.packet_seq ?? null,
                                recorded_at: inspectedPacket.recorded_at,
                                received_at: inspectedPacket.received_at,
                                latitude: inspectedPacket.latitude ?? null,
                                longitude: inspectedPacket.longitude ?? null,
                                speed_kmh: inspectedPacket.speed_kmh ?? null,
                                heading_deg: inspectedPacket.heading_deg ?? null,
                                satellites: inspectedPacket.satellites ?? null,
                                engine_rpm: inspectedPacket.engine_rpm ?? null,
                                coolant_temp_c: inspectedPacket.coolant_temp_c ?? null,
                                fuel_level_pct: inspectedPacket.fuel_level_pct ?? null,
                                battery_voltage: inspectedPacket.battery_voltage ?? null,
                                odometer_km: inspectedPacket.odometer_km ?? null,
                                ignition_on: inspectedPacket.ignition_on ?? null,
                                door_open: inspectedPacket.door_open ?? null,
                                dtc_codes: inspectedPacket.dtc_codes ?? [],
                                can_payload: inspectedPacket.can_payload ?? {},
                                raw_packet: inspectedPacket.raw_packet ?? null,
                              },
                              null,
                              2
                            )}
                          </pre>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </PageContainer>
  );
}

export default BusLiveTelemetryPage;
