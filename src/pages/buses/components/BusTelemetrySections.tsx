import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ReferenceLine,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { cn } from "cn";
import { getBusTelemetryStatus } from "@/features/buses/services/busTelemetryService";
import { getMapSemanticColors } from "@/lib/theme/mapColors";
import { notify } from "@/core/notifications/notificationService";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import {
  MapDot,
  MapMarker,
  MapSegmentedPolyline,
  type MapPolylineSegment,
} from "@/components/maps/MapOverlays";
import { fitMapBounds, flyToPoint } from "@/lib/maps/cameraUtils";
import { BusMapMarker } from "@/components/common/BusMapMarker";
import {
  DetailFieldGrid,
  DetailFieldRow,
  DetailMetricGrid,
  DetailSection,
} from "@/components/master-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type {
  IBusCamera,
  IBusTelemetryLatest,
  IBusTelemetryPacket,
  IBusWithCameras,
} from "@/shared/types/bus";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BatteryCharging,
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
  MapPin,
  Maximize2,
  Minimize2,
  Pause,
  PieChart as PieChartIcon,
  Play,
  Power,
  Radio,
  Route,
  Satellite,
  Terminal,
  Thermometer,
  Video,
  VideoOff,
} from "lucide-react";

export type TelemetryViewTab = "powertrain" | "map" | "cameras" | "inspector";
type ChartMode = "drivetrain" | "thermal_fuel" | "electrical";

const DRIVETRAIN_CHART_CONFIG = {
  speed: { label: "Speed (km/h)", color: "var(--primary)" },
  rpm: { label: "Engine RPM", color: "var(--info)" },
} satisfies ChartConfig;

const THERMAL_CHART_CONFIG = {
  fuel: { label: "Fuel (%)", color: "var(--success)" },
  coolant: { label: "Coolant (°C)", color: "var(--warning)" },
} satisfies ChartConfig;

const ELECTRICAL_CHART_CONFIG = {
  battery: { label: "Battery (V)", color: "var(--chart-2)" },
} satisfies ChartConfig;

const SPEED_BAND_CHART_CONFIG = {
  count: { label: "Packets", color: "var(--primary)" },
} satisfies ChartConfig;

const DUTY_CYCLE_CHART_CONFIG = {
  driving: { label: "Driving", color: "var(--success)" },
  idle: { label: "Engine Idle", color: "var(--warning)" },
  parked: { label: "Parked / Off", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

const SCATTER_CHART_CONFIG = {
  envelope: { label: "Operating Point", color: "var(--primary)" },
} satisfies ChartConfig;

const CAN_EXTENDED_CHART_CONFIG = {
  throttle: { label: "Throttle (%)", color: "var(--primary)" },
  oilPsi: { label: "Oil Pressure (PSI)", color: "var(--info)" },
  brakeBar: { label: "Brake (bar×10)", color: "var(--warning)" },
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

function RechartsRadialGauge({
  label,
  value,
  max,
  unit,
  decimals = 0,
  colorVar = "var(--primary)",
}: {
  label: string;
  value: number | null | undefined;
  max: number;
  unit: string;
  decimals?: number;
  colorVar?: string;
}) {
  const hasValue =
    value !== null && value !== undefined && Number.isFinite(value);
  const clampedValue = hasValue ? Math.max(0, Math.min(max, value)) : 0;
  const pct = hasValue ? Math.round((clampedValue / max) * 100) : 0;
  const gaugeConfig = useMemo<ChartConfig>(
    () => ({
      reading: { label, color: colorVar },
    }),
    [colorVar, label]
  );
  const data = useMemo(
    () => [{ name: label, reading: clampedValue, fill: colorVar }],
    [clampedValue, colorVar, label]
  );

  return (
    <div className="flex flex-col items-center justify-between rounded-xl border border-border/80 bg-surface-sunken/40 px-3 py-3.5">
      <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </span>

      <div className="relative h-[132px] w-full max-w-[200px]">
        <ChartContainer config={gaugeConfig} className="h-full w-full aspect-auto">
          <RadialBarChart
            data={data}
            startAngle={210}
            endAngle={-30}
            innerRadius="68%"
            outerRadius="98%"
            barSize={12}
          >
            <PolarAngleAxis
              type="number"
              domain={[0, max]}
              angleAxisId={0}
              tick={false}
            />
            <RadialBar
              dataKey="reading"
              cornerRadius={8}
              background={{ fill: "var(--muted)" }}
              isAnimationActive={false}
            />
          </RadialBarChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-3">
          <span className="font-mono text-2xl font-extrabold tracking-tight tabular-nums text-foreground">
            {hasValue ? value.toFixed(decimals) : "—"}
          </span>
          <span className="text-[11px] font-semibold text-muted-foreground">
            {unit}
          </span>
        </div>
      </div>

      <span className="rounded-full border border-border/80 bg-card px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
        {hasValue ? `${pct}% of ${max}` : `Max ${max}`}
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
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs transition-colors hover:border-brand-border/70",
        expanded && "col-span-full ring-2 ring-primary/35"
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-card px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
            <Camera className="size-3.5" />
          </span>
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
            variant="neutral"
            size="icon-xs"
            onClick={onToggleExpand}
            aria-label={expanded ? "Restore camera size" : "Expand camera"}
          >
            {expanded ? (
              <Minimize2 className="size-3.5" />
            ) : (
              <Maximize2 className="size-3.5" />
            )}
          </Button>
          {streamUrl && (
            <a
              href={streamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex size-6 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:border-brand-border hover:text-foreground"
              title="Open stream URL in new tab"
            >
              <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      </div>

      {streamUrl && !mediaError ? (
        <div
          className={cn(
            "relative w-full bg-surface-sunken",
            expanded ? "h-[480px]" : "aspect-video"
          )}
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
        <div className="flex min-h-[220px] flex-1 flex-col items-center justify-center gap-2.5 bg-surface-sunken/50 px-4 py-8 text-center">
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
                : "Edit this bus to attach an HLS (.m3u8), MJPEG, or WebRTC stream URL."}
            </p>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <span className="rounded-md border border-border bg-card px-2.5 py-1 font-mono text-foreground">
              LAN IP: {camera.camera_ip}
            </span>
            <Button
              type="button"
              size="xs"
              variant="neutral"
              onClick={() => void copyValue(camera.camera_ip, "Camera IP")}
            >
              <Copy className="size-3" data-icon="inline-start" />
              Copy IP
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-card px-3.5 py-2 text-[11px] text-muted-foreground">
        <span className="font-mono">IP: {camera.camera_ip}</span>
        <span>
          {[
            camera.maker,
            camera.serial_number ? `SN: ${camera.serial_number}` : null,
          ]
            .filter(Boolean)
            .join(" • ") || "Onboard Camera"}
        </span>
      </div>
    </div>
  );
}

interface BusTelemetrySectionsProps {
  bus: IBusWithCameras;
  latestTelemetry: IBusTelemetryLatest | null;
  packets: IBusTelemetryPacket[];
  isPacketsLoading: boolean;
  nowMs: number;
  activeView: TelemetryViewTab;
}

export function BusTelemetrySections({
  bus,
  latestTelemetry,
  packets,
  isPacketsLoading,
  nowMs,
  activeView,
}: BusTelemetrySectionsProps) {
  const gradPrefix = useId().replace(/:/g, "");
  const mapRef = useRef<google.maps.Map | null>(null);
  const [followBus, setFollowBus] = useState(true);
  const [chartMode, setChartMode] = useState<ChartMode>("drivetrain");
  const [expandedCameraId, setExpandedCameraId] = useState<string | null>(null);
  const [selectedPacketId, setSelectedPacketId] = useState<string | null>(null);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [prevBusId, setPrevBusId] = useState(bus.id);

  if (bus.id !== prevBusId) {
    setPrevBusId(bus.id);
    setSelectedPacketId(null);
    setExpandedCameraId(null);
    setFollowBus(true);
    setReplayIndex(null);
    setIsReplaying(false);
  }

  const activeTelemetry: IBusTelemetryLatest | IBusTelemetryPacket | null =
    useMemo(() => {
      if (packets.length > 0) {
        const newestPacket = packets[0];
        if (!latestTelemetry?.recorded_at) return newestPacket;
        return new Date(newestPacket.recorded_at).getTime() >=
          new Date(latestTelemetry.recorded_at).getTime()
          ? newestPacket
          : latestTelemetry;
      }
      return latestTelemetry;
    }, [latestTelemetry, packets]);

  const status = getBusTelemetryStatus(
    activeTelemetry as IBusTelemetryLatest | null,
    nowMs
  );

  const hasCoords =
    activeTelemetry?.latitude !== null &&
    activeTelemetry?.latitude !== undefined &&
    activeTelemetry?.longitude !== null &&
    activeTelemetry?.longitude !== undefined &&
    Number.isFinite(activeTelemetry.latitude) &&
    Number.isFinite(activeTelemetry.longitude);

  const chronologicalGpsPackets = useMemo(
    () =>
      [...packets]
        .reverse()
        .filter(
          (p) =>
            p.latitude !== null &&
            p.latitude !== undefined &&
            p.longitude !== null &&
            p.longitude !== undefined
        ),
    [packets]
  );

  const safeReplayIndex =
    replayIndex !== null && chronologicalGpsPackets.length > 0
      ? Math.min(replayIndex, chronologicalGpsPackets.length - 1)
      : null;

  const replayedPacket =
    safeReplayIndex !== null ? chronologicalGpsPackets[safeReplayIndex] : null;

  useEffect(() => {
    if (!isReplaying || chronologicalGpsPackets.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setReplayIndex((prev) => {
        const next = (prev ?? 0) + 1;
        if (next >= chronologicalGpsPackets.length) {
          setIsReplaying(false);
          return chronologicalGpsPackets.length - 1;
        }
        return next;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [chronologicalGpsPackets.length, isReplaying]);

  const mapColors = useMemo(() => getMapSemanticColors(), []);

  const speedColoredSegments = useMemo<MapPolylineSegment[]>(() => {
    if (chronologicalGpsPackets.length < 2) return [];
    const segs: MapPolylineSegment[] = [];
    for (let i = 1; i < chronologicalGpsPackets.length; i++) {
      const prev = chronologicalGpsPackets[i - 1];
      const curr = chronologicalGpsPackets[i];
      const spd = curr.speed_kmh ?? 0;
      const color =
        spd >= 75
          ? mapColors.destructive
          : spd < 15
            ? mapColors.warning
            : mapColors.success;
      segs.push({
        id: `${prev.id}-${curr.id}`,
        positions: [
          [prev.longitude!, prev.latitude!],
          [curr.longitude!, curr.latitude!],
        ],
        color,
        weight: spd >= 75 ? 5.5 : 4.5,
        opacity: 0.9,
        zIndex: spd >= 75 ? 4 : 2,
      });
    }
    return segs;
  }, [chronologicalGpsPackets, mapColors]);

  const waypoints = useMemo(
    () =>
      chronologicalGpsPackets.map((p) => ({
        id: p.id,
        position: { lat: p.latitude!, lng: p.longitude! },
        isEvent: Boolean(p.door_open) || (p.dtc_codes?.length ?? 0) > 0,
      })),
    [chronologicalGpsPackets]
  );

  const displayMapTelemetry = replayedPacket ?? activeTelemetry;
  const displayHasCoords =
    displayMapTelemetry?.latitude !== null &&
    displayMapTelemetry?.latitude !== undefined &&
    displayMapTelemetry?.longitude !== null &&
    displayMapTelemetry?.longitude !== undefined &&
    Number.isFinite(displayMapTelemetry.latitude) &&
    Number.isFinite(displayMapTelemetry.longitude);

  useEffect(() => {
    if (activeView !== "map" || !followBus || !displayHasCoords || !mapRef.current)
      return;
    flyToPoint(
      mapRef.current,
      {
        lat: displayMapTelemetry!.latitude!,
        lng: displayMapTelemetry!.longitude!,
      },
      14.5,
      replayedPacket ? 350 : 700
    );
  }, [activeView, displayHasCoords, displayMapTelemetry, followBus, replayedPacket]);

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
      flyToPoint(
        mapRef.current,
        { lat: activeTelemetry!.latitude!, lng: activeTelemetry!.longitude! },
        14.5,
        600
      );
      return;
    }
    if (valid.length === 1) {
      flyToPoint(
        mapRef.current,
        { lat: valid[0].latitude!, lng: valid[0].longitude! },
        14.5,
        600
      );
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
    fitMapBounds(
      mapRef.current,
      { north: maxLat, south: minLat, east: maxLng, west: minLng },
      { padding: 56, maxZoom: 16 }
    );
  }, [activeTelemetry, hasCoords, packets]);

  const chartData = useMemo(() => {
    return [...packets]
      .reverse()
      .slice(-40)
      .map((p) => {
        const can = (p.can_payload || {}) as Record<string, unknown>;
        const toNum = (v: unknown): number | null => {
          const n = Number(v);
          return v !== null && v !== undefined && v !== "" && Number.isFinite(n)
            ? n
            : null;
        };
        const throttle = toNum(can.throttle_pos_pct);
        const oilPsi = toNum(can.oil_pressure_psi);
        const brakeBarRaw = toNum(can.brake_pressure_bar);
        return {
          time: new Date(p.recorded_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          speed: p.speed_kmh != null ? Number(p.speed_kmh.toFixed(1)) : 0,
          rpm: p.engine_rpm != null ? Math.round(p.engine_rpm) : 0,
          coolant:
            p.coolant_temp_c != null ? Number(p.coolant_temp_c.toFixed(1)) : 0,
          fuel:
            p.fuel_level_pct != null ? Number(p.fuel_level_pct.toFixed(1)) : 0,
          battery:
            p.battery_voltage != null
              ? Number(p.battery_voltage.toFixed(2))
              : 0,
          throttle,
          oilPsi,
          brakeBar:
            brakeBarRaw != null ? Number((brakeBarRaw * 10).toFixed(1)) : null,
        };
      });
  }, [packets]);

  const hasExtendedCanTrace = useMemo(
    () =>
      chartData.filter(
        (d) => d.throttle != null || d.oilPsi != null || d.brakeBar != null
      ).length >= 2,
    [chartData]
  );

  const speedBandData = useMemo(() => {
    const bands = [
      { band: "Idle", range: "0–2", count: 0, fill: "var(--muted-foreground)" },
      { band: "Crawl", range: "2–20", count: 0, fill: "var(--info)" },
      { band: "City", range: "20–45", count: 0, fill: "var(--success)" },
      { band: "Cruise", range: "45–75", count: 0, fill: "var(--primary)" },
      { band: "Over", range: "75+", count: 0, fill: "var(--destructive)" },
    ];
    for (const p of packets) {
      const s = p.speed_kmh ?? 0;
      if (s < 2) bands[0].count++;
      else if (s < 20) bands[1].count++;
      else if (s < 45) bands[2].count++;
      else if (s < 75) bands[3].count++;
      else bands[4].count++;
    }
    return bands;
  }, [packets]);

  const dutyCycleData = useMemo(() => {
    let driving = 0;
    let idle = 0;
    let parked = 0;
    for (const p of packets) {
      if ((p.speed_kmh ?? 0) >= 2) driving++;
      else if (p.ignition_on && (p.engine_rpm ?? 0) > 0) idle++;
      else parked++;
    }
    return [
      { key: "driving", name: "Driving", value: driving, fill: "var(--success)" },
      { key: "idle", name: "Engine Idle", value: idle, fill: "var(--warning)" },
      { key: "parked", name: "Parked / Off", value: parked, fill: "var(--muted-foreground)" },
    ].filter((slice) => slice.value > 0);
  }, [packets]);

  const scatterEnvelopeData = useMemo(() => {
    return packets
      .filter((p) => p.speed_kmh != null && p.engine_rpm != null)
      .map((p) => ({
        speed: Number(p.speed_kmh!.toFixed(1)),
        rpm: Math.round(p.engine_rpm!),
        size: p.door_open ? 90 : 48,
      }));
  }, [packets]);

  const inspectedPacket = useMemo(() => {
    if (packets.length === 0) return null;
    return packets.find((p) => p.id === selectedPacketId) || packets[0];
  }, [packets, selectedPacketId]);

  const copyPacketJson = async (pkt: IBusTelemetryPacket) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(pkt, null, 2));
      notify.info("Copied packet JSON to clipboard");
    } catch {
      notify.error("Failed to copy packet JSON");
    }
  };

  const cameras = bus.bus_cameras || [];
  const canPayloadEntries = Object.entries(activeTelemetry?.can_payload || {});
  const fuelPct = activeTelemetry?.fuel_level_pct ?? null;
  const coolantC = activeTelemetry?.coolant_temp_c ?? null;
  const batteryV = activeTelemetry?.battery_voltage ?? null;
  const batteryPct =
    batteryV !== null
      ? Math.max(0, Math.min(100, ((batteryV - 20) / 10) * 100))
      : 0;
  const dtcCount = activeTelemetry?.dtc_codes?.length ?? 0;

  return (
    <>
      {/* Glanceable Live Telemetry KPIs */}
      <DetailMetricGrid
        items={[
          {
            label: "Road Speed",
            value:
              activeTelemetry?.speed_kmh != null
                ? `${activeTelemetry.speed_kmh.toFixed(1)} km/h`
                : "—",
            caption: `Heading ${formatCompassHeading(activeTelemetry?.heading_deg)} · ${activeTelemetry?.satellites ?? "—"} sats`,
            icon: <Gauge />,
            tone: "brand",
          },
          {
            label: "Engine RPM",
            value:
              activeTelemetry?.engine_rpm != null
                ? `${activeTelemetry.engine_rpm.toLocaleString()} RPM`
                : "—",
            caption: `Ignition ${
              activeTelemetry?.ignition_on === true
                ? "ON"
                : activeTelemetry?.ignition_on === false
                  ? "OFF"
                  : "—"
            } · Seq #${activeTelemetry?.packet_seq ?? "—"}`,
            icon: <Activity />,
            tone: "info",
          },
          {
            label: "Fuel & Coolant",
            value: `${fuelPct != null ? `${Math.round(fuelPct)}%` : "—"} · ${
              coolantC != null ? `${coolantC.toFixed(1)}°C` : "—"
            }`,
            caption:
              activeTelemetry?.odometer_km != null
                ? `Odometer ${Math.round(activeTelemetry.odometer_km).toLocaleString()} km`
                : "Thermal & tank levels",
            icon: <Fuel />,
            tone: coolantC != null && coolantC >= 98 ? "warning" : "success",
          },
          {
            label: "24V Bus & ECUs",
            value:
              batteryV != null
                ? `${batteryV.toFixed(1)} V · ${dtcCount} DTC`
                : `— · ${dtcCount} DTC`,
            caption:
              dtcCount > 0
                ? (activeTelemetry?.dtc_codes ?? []).join(", ")
                : "All ECUs healthy",
            icon: dtcCount > 0 ? <AlertTriangle /> : <BatteryCharging />,
            tone: dtcCount > 0 ? "destructive" : "success",
          },
        ]}
      />

      {activeView === "powertrain" && (
        <>
          <DetailSection
            title="Powertrain & Kinematics"
            description="Real-time road velocity, engine load, compass heading, and vehicle states."
            icon={<Gauge />}
            tone="brand"
            actions={
              <Badge
                variant="outline"
                className="font-mono text-[11px] tabular-nums"
              >
                Seq #{activeTelemetry?.packet_seq ?? "—"}
              </Badge>
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <RechartsRadialGauge
                  label="Road Speed"
                  value={activeTelemetry?.speed_kmh}
                  max={120}
                  unit="km/h"
                  decimals={1}
                  colorVar={
                    (activeTelemetry?.speed_kmh ?? 0) >= 75
                      ? "var(--destructive)"
                      : "var(--primary)"
                  }
                />
                <RechartsRadialGauge
                  label="Engine RPM"
                  value={activeTelemetry?.engine_rpm}
                  max={4000}
                  unit="RPM"
                  decimals={0}
                  colorVar={
                    (activeTelemetry?.engine_rpm ?? 0) >= 2800
                      ? "var(--warning)"
                      : "var(--info)"
                  }
                />
                <RechartsRadialGauge
                  label="Fuel Reserve"
                  value={fuelPct}
                  max={100}
                  unit="%"
                  decimals={0}
                  colorVar={
                    fuelPct != null && fuelPct <= 20
                      ? "var(--destructive)"
                      : "var(--success)"
                  }
                />
              </div>

              <DetailFieldGrid columns={3}>
                <DetailFieldRow
                  label="Heading"
                  value={formatCompassHeading(activeTelemetry?.heading_deg)}
                  icon={<Compass />}
                  tone="brand"
                  mono
                />
                <DetailFieldRow
                  label="GPS Satellites"
                  value={activeTelemetry?.satellites ?? "—"}
                  icon={<Satellite />}
                  tone="info"
                  mono
                />
                <DetailFieldRow
                  label="Odometer"
                  value={
                    activeTelemetry?.odometer_km != null
                      ? `${Math.round(activeTelemetry.odometer_km).toLocaleString()} km`
                      : "—"
                  }
                  icon={<Route />}
                  mono
                />
                <DetailFieldRow
                  label="Ignition"
                  value={
                    activeTelemetry?.ignition_on === true
                      ? "ON"
                      : activeTelemetry?.ignition_on === false
                        ? "OFF"
                        : "—"
                  }
                  icon={<Power />}
                  tone={activeTelemetry?.ignition_on ? "success" : "neutral"}
                  mono
                />
                <DetailFieldRow
                  label="Passenger Door"
                  value={
                    activeTelemetry?.door_open === true
                      ? "Open"
                      : activeTelemetry?.door_open === false
                        ? "Closed"
                        : "—"
                  }
                  icon={
                    activeTelemetry?.door_open ? <DoorOpen /> : <DoorClosed />
                  }
                  tone={activeTelemetry?.door_open ? "warning" : "neutral"}
                />
                <DetailFieldRow
                  label="ECU Diagnostics"
                  value={
                    dtcCount > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {(activeTelemetry?.dtc_codes ?? []).map((code) => (
                          <Badge
                            key={code}
                            variant="destructive"
                            className="font-mono text-[10px]"
                          >
                            {code}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <Badge variant="success" className="text-[10px]">
                        Healthy (0 DTC)
                      </Badge>
                    )
                  }
                  icon={<AlertTriangle />}
                  tone={dtcCount > 0 ? "destructive" : "success"}
                />
              </DetailFieldGrid>
            </div>
          </DetailSection>

          <DetailSection
            title="Live CAN Time-Series Analytics"
            description={`Plotting the latest ${chartData.length} real-time telemetry packets.`}
            icon={<Activity />}
            tone="info"
            actions={
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                value={[chartMode]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (
                    next === "drivetrain" ||
                    next === "thermal_fuel" ||
                    next === "electrical"
                  ) {
                    setChartMode(next);
                  }
                }}
                aria-label="Select CAN chart series"
              >
                <ToggleGroupItem
                  value="drivetrain"
                  className="h-7 px-2.5 text-[11px]"
                >
                  Speed &amp; RPM
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="thermal_fuel"
                  className="h-7 px-2.5 text-[11px]"
                >
                  Coolant &amp; Fuel
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="electrical"
                  className="h-7 px-2.5 text-[11px]"
                >
                  Battery Bus
                </ToggleGroupItem>
              </ToggleGroup>
            }
          >
            {chartData.length < 2 ? (
              <div className="flex h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 px-4 text-center">
                <Activity className="mb-2 size-6 text-muted-foreground" />
                <p className="text-xs font-medium text-foreground">
                  Waiting for trend samples
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  At least 2 CAN packets are needed to plot the live time-series chart.
                </p>
              </div>
            ) : chartMode === "drivetrain" ? (
              <ChartContainer
                config={DRIVETRAIN_CHART_CONFIG}
                className="h-[290px] w-full aspect-auto"
              >
                <ComposedChart
                  data={chartData}
                  margin={{ top: 10, right: 6, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id={`${gradPrefix}-speed`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="var(--primary)"
                        stopOpacity={0.35}
                      />
                      <stop
                        offset="95%"
                        stopColor="var(--primary)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="time"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                    fontSize={11}
                  />
                  <YAxis
                    yAxisId="speed"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    domain={[0, "auto"]}
                  />
                  <YAxis
                    yAxisId="rpm"
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    domain={[0, 4000]}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <ReferenceLine
                    yAxisId="speed"
                    y={75}
                    stroke="var(--destructive)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                  <Area
                    yAxisId="speed"
                    type="monotone"
                    dataKey="speed"
                    stroke="var(--primary)"
                    fill={`url(#${gradPrefix}-speed)`}
                    strokeWidth={2.2}
                  />
                  <Line
                    yAxisId="rpm"
                    type="monotone"
                    dataKey="rpm"
                    stroke="var(--info)"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ChartContainer>
            ) : chartMode === "thermal_fuel" ? (
              <ChartContainer
                config={THERMAL_CHART_CONFIG}
                className="h-[290px] w-full aspect-auto"
              >
                <ComposedChart
                  data={chartData}
                  margin={{ top: 10, right: 6, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id={`${gradPrefix}-fuel`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="var(--success)"
                        stopOpacity={0.32}
                      />
                      <stop
                        offset="95%"
                        stopColor="var(--success)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="time"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                    fontSize={11}
                  />
                  <YAxis
                    yAxisId="fuel"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    domain={[0, 100]}
                  />
                  <YAxis
                    yAxisId="coolant"
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    domain={[50, 120]}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <ReferenceLine
                    yAxisId="coolant"
                    y={100}
                    stroke="var(--destructive)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                  <Area
                    yAxisId="fuel"
                    type="monotone"
                    dataKey="fuel"
                    stroke="var(--success)"
                    fill={`url(#${gradPrefix}-fuel)`}
                    strokeWidth={2}
                  />
                  <Line
                    yAxisId="coolant"
                    type="monotone"
                    dataKey="coolant"
                    stroke="var(--warning)"
                    strokeWidth={2.2}
                    dot={false}
                  />
                </ComposedChart>
              </ChartContainer>
            ) : (
              <ChartContainer
                config={ELECTRICAL_CHART_CONFIG}
                className="h-[290px] w-full aspect-auto"
              >
                <ComposedChart
                  data={chartData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id={`${gradPrefix}-batt`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="var(--chart-2)"
                        stopOpacity={0.35}
                      />
                      <stop
                        offset="95%"
                        stopColor="var(--chart-2)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="time"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={24}
                    fontSize={11}
                  />
                  <YAxis
                    domain={[21, 29.5]}
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <ReferenceLine
                    y={22.5}
                    stroke="var(--warning)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.8}
                  />
                  <ReferenceLine
                    y={28.8}
                    stroke="var(--destructive)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.8}
                  />
                  <Area
                    type="monotone"
                    dataKey="battery"
                    stroke="var(--chart-2)"
                    fill={`url(#${gradPrefix}-batt)`}
                    strokeWidth={2.2}
                  />
                </ComposedChart>
              </ChartContainer>
            )}
          </DetailSection>

          {/* Speed Distribution Histogram + Duty Cycle Donut */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <DetailSection
              title="Speed Band Distribution"
              description="Packet count across city cruise, crawl, idle, and overspeed bands."
              icon={<BarChart3 />}
              tone="brand"
            >
              {packets.length === 0 ? (
                <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  No speed samples recorded yet.
                </div>
              ) : (
                <ChartContainer
                  config={SPEED_BAND_CHART_CONFIG}
                  className="h-[220px] w-full aspect-auto"
                >
                  <BarChart
                    data={speedBandData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="band"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                      fontSize={11}
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={42}>
                      {speedBandData.map((entry) => (
                        <Cell key={entry.band} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              )}
            </DetailSection>

            <DetailSection
              title="Vehicle Duty Cycle Split"
              description="Proportion of recent packets spent driving, idling, or parked."
              icon={<PieChartIcon />}
              tone="success"
            >
              {dutyCycleData.length === 0 ? (
                <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  No duty-cycle samples recorded yet.
                </div>
              ) : (
                <div className="relative h-[220px] w-full">
                  <ChartContainer
                    config={DUTY_CYCLE_CHART_CONFIG}
                    className="h-full w-full aspect-auto"
                  >
                    <PieChart>
                      <ChartTooltip content={<ChartTooltipContent nameKey="key" />} />
                      <ChartLegend content={<ChartLegendContent nameKey="key" />} />
                      <Pie
                        data={dutyCycleData}
                        dataKey="value"
                        nameKey="key"
                        innerRadius={54}
                        outerRadius={78}
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        {dutyCycleData.map((slice) => (
                          <Cell key={slice.key} fill={slice.fill} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
                    <span className="font-mono text-lg font-extrabold tabular-nums text-foreground">
                      {packets.length}
                    </span>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Packets
                    </span>
                  </div>
                </div>
              )}
            </DetailSection>
          </div>

          {/* Speed vs. RPM Operating Envelope Scatter + Extended CAN Signals Trace */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <DetailSection
              title="Speed vs. Engine RPM Envelope"
              description="Gear efficiency scatter — highlights high-RPM and overspeed zones."
              icon={<Gauge />}
              tone="info"
            >
              {scatterEnvelopeData.length < 2 ? (
                <div className="flex h-[230px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  At least 2 packets with speed &amp; RPM are needed.
                </div>
              ) : (
                <ChartContainer
                  config={SCATTER_CHART_CONFIG}
                  className="h-[230px] w-full aspect-auto"
                >
                  <ScatterChart
                    margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      dataKey="speed"
                      name="Speed"
                      unit=" km/h"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <YAxis
                      type="number"
                      dataKey="rpm"
                      name="RPM"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <ZAxis type="number" dataKey="size" range={[36, 90]} />
                    <ChartTooltip
                      cursor={{ strokeDasharray: "3 3" }}
                      content={<ChartTooltipContent />}
                    />
                    <ReferenceLine
                      x={75}
                      stroke="var(--destructive)"
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                    />
                    <ReferenceLine
                      y={2800}
                      stroke="var(--warning)"
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                    />
                    <Scatter
                      name="envelope"
                      data={scatterEnvelopeData}
                      fill="var(--primary)"
                      fillOpacity={0.75}
                    />
                  </ScatterChart>
                </ChartContainer>
              )}
            </DetailSection>

            <DetailSection
              title="Throttle, Brake & Oil Pressure Trace"
              description="Live actuator & lubrication signals decoded from can_payload."
              icon={<Activity />}
              tone="warning"
            >
              {!hasExtendedCanTrace ? (
                <div className="flex h-[230px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 px-4 text-center text-xs text-muted-foreground">
                  Stream packets containing throttle_pos_pct, brake_pressure_bar, or oil_pressure_psi in can_payload to plot actuator trends.
                </div>
              ) : (
                <ChartContainer
                  config={CAN_EXTENDED_CHART_CONFIG}
                  className="h-[230px] w-full aspect-auto"
                >
                  <ComposedChart
                    data={chartData}
                    margin={{ top: 10, right: 8, left: -16, bottom: 0 }}
                  >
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
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="brakeBar"
                      fill="var(--warning)"
                      fillOpacity={0.55}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={14}
                    />
                    <Area
                      type="monotone"
                      dataKey="throttle"
                      stroke="var(--primary)"
                      fill="var(--primary)"
                      fillOpacity={0.16}
                      strokeWidth={2}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="oilPsi"
                      stroke="var(--info)"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                  </ComposedChart>
                </ChartContainer>
              )}
            </DetailSection>
          </div>

          <DetailSection
            title="Subsystems & Electrical Health"
            description="Fuel reserve, engine coolant temperature, and 24V electrical bus levels."
            icon={<BatteryCharging />}
            tone="success"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2 rounded-xl border border-border/80 bg-surface-sunken/40 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
                    <Fuel className="size-3.5 text-success" />
                    Fuel Level
                  </span>
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    {fuelPct !== null ? `${Math.round(fuelPct)}%` : "—"}
                  </span>
                </div>
                <Progress
                  value={fuelPct ?? 0}
                  className="[&_[data-slot=progress-track]]:h-2"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-border/80 bg-surface-sunken/40 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
                    <Thermometer className="size-3.5 text-warning" />
                    Coolant Temp
                  </span>
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    {coolantC !== null ? `${coolantC.toFixed(1)} °C` : "—"}
                  </span>
                </div>
                <Progress
                  value={
                    coolantC !== null
                      ? Math.min(100, (coolantC / 120) * 100)
                      : 0
                  }
                  className="[&_[data-slot=progress-track]]:h-2"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-border/80 bg-surface-sunken/40 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
                    <BatteryCharging className="size-3.5 text-brand-text" />
                    24V Battery Bus
                  </span>
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    {batteryV !== null ? `${batteryV.toFixed(1)} V` : "—"}
                  </span>
                </div>
                <Progress
                  value={batteryPct}
                  className="[&_[data-slot=progress-track]]:h-2"
                />
              </div>
            </div>
          </DetailSection>

          <DetailSection
            title="Decoded Extended CAN Signals"
            description="Additional CAN frame signals parsed from the latest packet (can_payload)."
            icon={<Terminal />}
            tone="neutral"
            actions={
              <Badge
                variant="secondary"
                className="font-mono text-[10px] tabular-nums"
              >
                {canPayloadEntries.length} signals
              </Badge>
            }
          >
            {canPayloadEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface-sunken/40 px-4 py-8 text-center text-xs text-muted-foreground">
                No extended CAN signals in the current packet.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                {canPayloadEntries.map(([key, val]) => (
                  <div
                    key={key}
                    className="rounded-xl border border-border/80 bg-background px-3 py-2.5 transition-colors hover:border-brand-border"
                  >
                    <span className="block truncate text-[11px] font-medium text-muted-foreground">
                      {formatSignalLabel(key)}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-sm font-bold text-foreground">
                      {typeof val === "object"
                        ? JSON.stringify(val)
                        : String(val)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </DetailSection>
        </>
      )}

      {activeView === "map" && (
        <DetailSection
          title="Live GPS Position & Breadcrumb Trail"
          description={
            hasCoords
              ? `${activeTelemetry!.latitude!.toFixed(5)}, ${activeTelemetry!.longitude!.toFixed(5)} · Heading ${formatCompassHeading(activeTelemetry?.heading_deg)} · ${activeTelemetry?.satellites ?? "—"} satellites`
              : "Waiting for GPS coordinates from onboard unit"
          }
          icon={<MapPin />}
          tone="info"
          contentClassName="p-0"
          actions={
            <>
              <Button
                type="button"
                size="xs"
                variant={followBus ? "primary" : "neutral"}
                onClick={() => setFollowBus((v) => !v)}
                disabled={!hasCoords}
              >
                <Crosshair className="size-3.5" data-icon="inline-start" />
                {followBus ? "Following Bus" : "Follow Bus"}
              </Button>
              <Button
                type="button"
                size="xs"
                variant="neutral"
                onClick={fitTrailBounds}
                disabled={!hasCoords && packets.length === 0}
              >
                <LocateFixed className="size-3.5" data-icon="inline-start" />
                Fit Trail ({waypoints.length})
              </Button>
            </>
          }
        >
          <div className="relative h-[500px] w-full">
            {displayHasCoords ? (
              <>
                <GoogleMapView
                  mapRef={mapRef}
                  defaultCenter={{
                    lat: displayMapTelemetry!.latitude!,
                    lng: displayMapTelemetry!.longitude!,
                  }}
                  defaultZoom={14.5}
                >
                  <MapSegmentedPolyline segments={speedColoredSegments} />

                  {waypoints.map((waypoint) => (
                    <MapDot
                      key={waypoint.id}
                      position={waypoint.position}
                      color={waypoint.isEvent ? mapColors.destructive : mapColors.info}
                      borderColor={mapColors.background}
                      size={waypoint.isEvent ? 10 : 7}
                      zIndex={waypoint.isEvent ? 6 : 1}
                    />
                  ))}

                  <MapMarker
                    position={{
                      lat: displayMapTelemetry!.latitude!,
                      lng: displayMapTelemetry!.longitude!,
                    }}
                    anchor="center"
                    zIndex={10}
                  >
                    <BusMapMarker
                      label={bus.registration_number}
                      bearing={displayMapTelemetry?.heading_deg}
                      hasFault={(displayMapTelemetry?.dtc_codes?.length ?? 0) > 0}
                      activePulse={!replayedPacket && status === "moving"}
                      size="lg"
                      ariaLabel={`Position of ${bus.registration_number}`}
                    />
                  </MapMarker>
                </GoogleMapView>

                {/* Speed-Band Legend */}
                <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-border/80 bg-card/95 px-2.5 py-1.5 text-[10px] font-semibold shadow-elevated backdrop-blur-xs">
                  <span className="inline-flex items-center gap-1 text-foreground">
                    <span className="h-1.5 w-3 rounded-full bg-warning" />
                    &lt;15 km/h
                  </span>
                  <span className="inline-flex items-center gap-1 text-foreground">
                    <span className="h-1.5 w-3 rounded-full bg-success" />
                    15–74
                  </span>
                  <span className="inline-flex items-center gap-1 text-foreground">
                    <span className="h-1.5 w-3 rounded-full bg-destructive" />
                    75+ km/h
                  </span>
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 bg-surface-sunken/50 px-6 text-center">
                <MapPin className="size-8 text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">
                  No GPS Lock Received Yet
                </p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  As soon as {bus.registration_number} transmits latitude &amp; longitude in a packet, its live marker and speed-coded route trail will plot here automatically.
                </p>
              </div>
            )}
          </div>

          {/* Interactive Historical Trip Replay Scrubber */}
          {chronologicalGpsPackets.length >= 2 && (
            <div className="flex flex-col gap-2.5 border-t border-border/80 bg-card px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="xs"
                    variant={isReplaying ? "primary" : "outline"}
                    className={
                      isReplaying
                        ? undefined
                        : "border-border bg-card text-foreground"
                    }
                    onClick={() => {
                      if (isReplaying) {
                        setIsReplaying(false);
                      } else {
                        if (
                          safeReplayIndex === null ||
                          safeReplayIndex >= chronologicalGpsPackets.length - 1
                        ) {
                          setReplayIndex(0);
                        }
                        setIsReplaying(true);
                      }
                    }}
                  >
                    {isReplaying ? (
                      <Pause className="size-3" data-icon="inline-start" />
                    ) : (
                      <Play className="size-3" data-icon="inline-start" />
                    )}
                    {isReplaying ? "Pause Replay" : "Replay Trail"}
                  </Button>

                  <Button
                    type="button"
                    size="xs"
                    variant={replayedPacket ? "secondary" : "primary"}
                    onClick={() => {
                      setIsReplaying(false);
                      setReplayIndex(null);
                    }}
                  >
                    <Radio className="size-3" data-icon="inline-start" />
                    Live
                  </Button>

                  <span className="font-mono text-[11px] font-semibold text-foreground tabular-nums">
                    {replayedPacket
                      ? new Date(replayedPacket.recorded_at).toLocaleTimeString()
                      : "Live Position"}
                  </span>
                </div>

                {displayMapTelemetry && (
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      {displayMapTelemetry.speed_kmh != null
                        ? `${displayMapTelemetry.speed_kmh.toFixed(1)} km/h`
                        : "—"}
                    </span>
                    <span>·</span>
                    <span>
                      {displayMapTelemetry.engine_rpm != null
                        ? `${displayMapTelemetry.engine_rpm} RPM`
                        : "—"}
                    </span>
                    <span>·</span>
                    <span>
                      Fuel{" "}
                      {displayMapTelemetry.fuel_level_pct != null
                        ? `${Math.round(displayMapTelemetry.fuel_level_pct)}%`
                        : "—"}
                    </span>
                    <span>·</span>
                    <span>
                      {displayMapTelemetry.door_open ? "Door Open" : "Door Closed"}
                    </span>
                  </div>
                )}
              </div>

              <input
                type="range"
                aria-label="Scrub trip replay timeline"
                min={0}
                max={chronologicalGpsPackets.length - 1}
                value={safeReplayIndex ?? chronologicalGpsPackets.length - 1}
                onChange={(e) => {
                  setIsReplaying(false);
                  setReplayIndex(Number(e.target.value));
                }}
                className="h-1.5 w-full cursor-pointer accent-primary"
              />
            </div>
          )}
        </DetailSection>
      )}

      {activeView === "cameras" && (
        <DetailSection
          title="Onboard Camera Live Feeds"
          description={`${cameras.length} camera(s) registered on ${bus.registration_number} · Expand any feed for cinema inspection.`}
          icon={<Video />}
          tone="brand"
          actions={
            <Badge variant="outline" className="text-xs tabular-nums">
              {cameras.filter((c) => Boolean(c.stream_url)).length} Active Stream(s)
            </Badge>
          }
        >
          {cameras.length === 0 ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-sunken/40 px-4 py-10 text-center">
              <Camera className="size-8 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">
                No Cameras Attached to {bus.registration_number}
              </p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Edit this bus to attach onboard camera IPs and HLS/MJPEG/WebRTC stream URLs.
              </p>
            </div>
          ) : (
            <div
              className={cn(
                "grid grid-cols-1 gap-4",
                cameras.length > 1 && "md:grid-cols-2"
              )}
            >
              {cameras.map((cam) => (
                <CameraStreamPanelCard
                  key={cam.id}
                  camera={cam}
                  expanded={expandedCameraId === cam.id}
                  onToggleExpand={() =>
                    setExpandedCameraId((prev) =>
                      prev === cam.id ? null : cam.id
                    )
                  }
                />
              ))}
            </div>
          )}
        </DetailSection>
      )}

      {activeView === "inspector" && (
        <DetailSection
          title="Real-Time CAN Packet Stream & Payload Inspector"
          description="Live append-only packets from bus_telemetry_packets — select any packet to inspect full CAN & GPS payload."
          icon={<Terminal />}
          tone="neutral"
          actions={
            <>
              <Badge variant="outline" className="font-mono text-xs tabular-nums">
                {packets.length} buffered
              </Badge>
              {inspectedPacket && (
                <Button
                  type="button"
                  size="xs"
                  variant="neutral"
                  onClick={() => void copyPacketJson(inspectedPacket)}
                >
                  <Copy className="size-3.5" data-icon="inline-start" />
                  Copy JSON
                </Button>
              )}
            </>
          }
        >
          {isPacketsLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : packets.length === 0 ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 px-4 py-10 text-center text-xs text-muted-foreground">
              No packets recorded yet for {bus.registration_number}. New packets pushed to Supabase will stream here live.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="max-h-[480px] space-y-1.5 overflow-y-auto pr-1 lg:col-span-5">
                {packets.map((pkt) => {
                  const isSelected = inspectedPacket?.id === pkt.id;
                  return (
                    <button
                      key={pkt.id}
                      type="button"
                      onClick={() => setSelectedPacketId(pkt.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors",
                        isSelected
                          ? "border-brand-border bg-brand-subtle text-brand-subtle-foreground shadow-2xs"
                          : "border-border/80 bg-background hover:border-brand-border/60 hover:bg-surface-hover"
                      )}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="block font-mono text-xs font-semibold">
                          {pkt.packet_seq != null
                            ? `#${pkt.packet_seq} · `
                            : ""}
                          {new Date(pkt.recorded_at).toLocaleTimeString()}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">
                          {pkt.speed_kmh != null
                            ? `${pkt.speed_kmh.toFixed(1)} km/h`
                            : "—"}{" "}
                          ·{" "}
                          {pkt.engine_rpm != null
                            ? `${pkt.engine_rpm} RPM`
                            : "—"}{" "}
                          ·{" "}
                          {pkt.fuel_level_pct != null
                            ? `${Math.round(pkt.fuel_level_pct)}%`
                            : "—"}{" "}
                          ·{" "}
                          {pkt.battery_voltage != null
                            ? `${pkt.battery_voltage.toFixed(1)}V`
                            : "—"}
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

              <div className="flex flex-col rounded-xl border border-border/80 bg-surface-sunken/50 p-3 lg:col-span-7">
                {inspectedPacket && (
                  <>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Packet Payload (Seq #{inspectedPacket.packet_seq ?? "—"})
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {new Date(inspectedPacket.recorded_at).toISOString()}
                      </span>
                    </div>
                    <pre className="max-h-[430px] flex-1 overflow-auto rounded-lg border border-border bg-card p-3 font-mono text-xs leading-relaxed text-foreground">
                      {JSON.stringify(
                        {
                          bus_id: inspectedPacket.bus_id,
                          device_id: bus.device_id ?? null,
                          packet_seq: inspectedPacket.packet_seq ?? null,
                          recorded_at: inspectedPacket.recorded_at,
                          received_at: inspectedPacket.received_at,
                          latitude: inspectedPacket.latitude ?? null,
                          longitude: inspectedPacket.longitude ?? null,
                          speed_kmh: inspectedPacket.speed_kmh ?? null,
                          heading_deg: inspectedPacket.heading_deg ?? null,
                          satellites: inspectedPacket.satellites ?? null,
                          engine_rpm: inspectedPacket.engine_rpm ?? null,
                          coolant_temp_c:
                            inspectedPacket.coolant_temp_c ?? null,
                          fuel_level_pct:
                            inspectedPacket.fuel_level_pct ?? null,
                          battery_voltage:
                            inspectedPacket.battery_voltage ?? null,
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
        </DetailSection>
      )}
    </>
  );
}
