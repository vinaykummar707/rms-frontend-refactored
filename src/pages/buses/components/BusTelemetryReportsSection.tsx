import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { useAuthStore } from "@/core/auth/authStore";
import { notify } from "@/core/notifications/notificationService";
import { downloadCsvFile } from "@/shared/utils/csvExport";
import { fitMapBounds, flyToPoint } from "@/lib/maps/cameraUtils";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { MapMarker } from "@/components/maps/MapOverlays";
import { useBusTelemetryReportData } from "@/features/buses/hooks/useBusLiveTelemetry";
import { updateBusTelemetryAlertStatus } from "@/features/buses/services/busTelemetryService";
import { buildBusTelemetryReport } from "@/features/buses/services/telemetryAnalytics";
import {
  DetailMetricGrid,
  DetailSection,
} from "@/components/master-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { BusAlertType, IBusWithCameras } from "@/shared/types/bus";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Fuel,
  Gauge,
  LocateFixed,
  MapPin,
  PieChart as PieChartIcon,
  Radar as RadarIcon,
  Route,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";

type ReportWindowDays = 1 | 7 | 30;
type AlertFilter = "all" | "open" | "critical" | "warning";

const DAILY_CHART_CONFIG = {
  distanceKm: { label: "Distance (km)", color: "var(--primary)" },
  avgSpeedKmh: { label: "Avg Speed (km/h)", color: "var(--info)" },
  maxSpeedKmh: { label: "Max Speed (km/h)", color: "var(--warning)" },
} satisfies ChartConfig;

const DRIVE_IDLE_CHART_CONFIG = {
  drivingMinutes: { label: "Driving (min)", color: "var(--success)" },
  idleMinutes: { label: "Idling (min)", color: "var(--warning)" },
} satisfies ChartConfig;

const FUEL_TRAJECTORY_CONFIG = {
  fuel: { label: "Fuel Level (%)", color: "var(--success)" },
} satisfies ChartConfig;

const SAFETY_RADAR_CONFIG = {
  score: { label: "Health Score", color: "var(--primary)" },
} satisfies ChartConfig;

const ALERT_TYPE_META: Record<
  BusAlertType,
  { label: string; color: string }
> = {
  door_open_moving: { label: "Door Safety", color: "var(--destructive)" },
  overheating: { label: "Overheating", color: "var(--chart-5)" },
  dtc_fault: { label: "DTC Fault", color: "var(--chart-4)" },
  fuel_drop: { label: "Fuel Drop", color: "var(--destructive)" },
  overspeed: { label: "Overspeed", color: "var(--warning)" },
  harsh_braking: { label: "Harsh Brake", color: "var(--chart-3)" },
  low_battery: { label: "Low Battery", color: "var(--info)" },
  high_battery: { label: "High Voltage", color: "var(--chart-2)" },
};

const ALERT_PIE_CONFIG = Object.fromEntries(
  Object.entries(ALERT_TYPE_META).map(([k, v]) => [k, { label: v.label, color: v.color }])
) satisfies ChartConfig;

function formatMinutes(totalMin: number): string {
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BusTelemetryReportsSection({
  bus,
}: {
  bus: IBusWithCameras;
}) {
  const gradPrefix = useId().replace(/:/g, "");
  const user = useAuthStore((state) => state.user);
  const [windowDays, setWindowDays] = useState<ReportWindowDays>(7);
  const [alertFilter, setAlertFilter] = useState<AlertFilter>("all");
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const hotspotMapRef = useRef<google.maps.Map | null>(null);
  const [hotspotMapReady, setHotspotMapReady] = useState(false);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);

  const { packets, alerts, dailySummaries, isLoading, refetchAll } =
    useBusTelemetryReportData(bus.id, windowDays, Boolean(bus.id));

  const report = useMemo(
    () => buildBusTelemetryReport(packets, alerts, dailySummaries),
    [packets, alerts, dailySummaries]
  );

  const fuelTrajectoryData = useMemo(() => {
    const withFuel = [...packets]
      .filter((p) => p.fuel_level_pct != null && Number.isFinite(p.fuel_level_pct))
      .sort(
        (a, b) =>
          new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
      );
    // Downsample cleanly to at most 60 points for smooth multi-day plotting
    const step = Math.max(1, Math.ceil(withFuel.length / 60));
    const sampled: Array<{ time: string; fuel: number }> = [];
    for (let i = 0; i < withFuel.length; i += step) {
      const p = withFuel[i];
      const d = new Date(p.recorded_at);
      sampled.push({
        time:
          windowDays === 1
            ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        fuel: Number(p.fuel_level_pct!.toFixed(1)),
      });
    }
    return sampled;
  }, [packets, windowDays]);

  const safetyRadarData = useMemo(() => {
    const clamp = (v: number) => Math.max(10, Math.min(100, Math.round(v)));
    return [
      {
        axis: "Speed",
        score: clamp(100 - report.safetyCounts.overspeed * 14),
      },
      {
        axis: "Braking",
        score: clamp(
          100 -
            report.safetyCounts.harshBraking * 16 -
            report.safetyCounts.harshAccel * 8
        ),
      },
      {
        axis: "Door Safety",
        score: clamp(100 - report.safetyCounts.doorOpenMoving * 30),
      },
      {
        axis: "RPM Eco",
        score: clamp(100 - report.safetyCounts.highRpm * 10),
      },
      {
        axis: "ECU / Link",
        score: clamp(
          100 - report.dtcHistory.length * 18 - report.packetLossPct * 1.5
        ),
      },
    ];
  }, [report]);

  const alertBreakdownData = useMemo(() => {
    const counts = new Map<BusAlertType, number>();
    for (const a of report.alerts) {
      counts.set(a.alertType, (counts.get(a.alertType) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([type, count]) => ({
        key: type,
        name: ALERT_TYPE_META[type]?.label ?? type,
        value: count,
        fill: ALERT_TYPE_META[type]?.color ?? "var(--primary)",
      }))
      .sort((a, b) => b.value - a.value);
  }, [report.alerts]);

  const safetyGaugeData = useMemo(
    () => [
      {
        name: "Safety",
        score: report.safetyScore,
        fill:
          report.safetyScore >= 85
            ? "var(--success)"
            : report.safetyScore >= 65
              ? "var(--warning)"
              : "var(--destructive)",
      },
    ],
    [report.safetyScore]
  );

  const openAlertsCount = useMemo(
    () => report.alerts.filter((a) => !a.resolvedAt).length,
    [report.alerts]
  );

  const filteredAlerts = useMemo(() => {
    return report.alerts.filter((a) => {
      if (alertFilter === "open") return !a.resolvedAt;
      if (alertFilter === "critical") return a.severity === "critical";
      if (alertFilter === "warning") return a.severity === "warning";
      return true;
    });
  }, [report.alerts, alertFilter]);

  const geoAlerts = useMemo(
    () =>
      filteredAlerts.filter(
        (a) =>
          a.latitude !== null &&
          a.longitude !== null &&
          Number.isFinite(a.latitude) &&
          Number.isFinite(a.longitude)
      ),
    [filteredAlerts]
  );

  const selectedHotspot = useMemo(
    () => geoAlerts.find((a) => a.id === selectedHotspotId) ?? null,
    [geoAlerts, selectedHotspotId]
  );

  const fitHotspots = useCallback(() => {
    const map = hotspotMapRef.current;
    if (!map || !hotspotMapReady || geoAlerts.length === 0) return;
    if (geoAlerts.length === 1) {
      flyToPoint(
        map,
        { lat: geoAlerts[0].latitude!, lng: geoAlerts[0].longitude! },
        15,
        450
      );
      return;
    }
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const a of geoAlerts) {
      if (a.latitude! < minLat) minLat = a.latitude!;
      if (a.latitude! > maxLat) maxLat = a.latitude!;
      if (a.longitude! < minLng) minLng = a.longitude!;
      if (a.longitude! > maxLng) maxLng = a.longitude!;
    }
    fitMapBounds(
      map,
      { north: maxLat, south: minLat, east: maxLng, west: minLng },
      { padding: 50, maxZoom: 15 }
    );
  }, [geoAlerts, hotspotMapReady]);

  useEffect(() => {
    fitHotspots();
  }, [fitHotspots]);

  const handleAlertAction = async (
    alertId: string,
    action: "acknowledge" | "resolve"
  ) => {
    try {
      setBusyAlertId(alertId);
      await updateBusTelemetryAlertStatus(
        alertId,
        action,
        user?.user_id || user?.id || null
      );
      await refetchAll();
      notify.success(
        action === "resolve" ? "Alert marked resolved" : "Alert acknowledged"
      );
    } catch {
      notify.error("Could not update alert status");
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleExportDailyCsv = () => {
    if (report.daily.length === 0) {
      notify.info("No daily telemetry data available to export.");
      return;
    }
    downloadCsvFile(
      `${bus.registration_number}-utilization-${windowDays}d.csv`,
      [
        "Date",
        "Packets",
        "Distance (km)",
        "Driving (min)",
        "Idle (min)",
        "Avg Speed (km/h)",
        "Max Speed (km/h)",
        "Max Coolant (C)",
        "Min Battery (V)",
        "Fuel Consumed (%)",
        "Overspeed Events",
        "Door Open Moving",
        "DTC Events",
      ],
      report.daily.map((d) => [
        d.date,
        d.packets,
        d.distanceKm,
        d.drivingMinutes,
        d.idleMinutes,
        d.avgSpeedKmh,
        d.maxSpeedKmh,
        d.maxCoolantC ?? "",
        d.minBatteryV ?? "",
        d.fuelConsumedPct,
        d.overspeedCount,
        d.doorMovingCount,
        d.dtcEventCount,
      ])
    );
    notify.success(`Exported ${report.daily.length} day(s) utilization report`);
  };

  const handleExportAlertsCsv = () => {
    if (report.alerts.length === 0) {
      notify.info("No telemetry alerts to export.");
      return;
    }
    downloadCsvFile(
      `${bus.registration_number}-alerts-${windowDays}d.csv`,
      [
        "Recorded At",
        "Severity",
        "Type",
        "Title",
        "Description",
        "Value",
        "Threshold",
        "Status",
      ],
      report.alerts.map((a) => [
        a.recordedAt,
        a.severity,
        a.alertType,
        a.title,
        a.description,
        a.metricValue ?? "",
        a.thresholdValue ?? "",
        a.resolvedAt ? "Resolved" : a.acknowledgedAt ? "Acknowledged" : "Open",
      ])
    );
    notify.success(`Exported ${report.alerts.length} telemetry alert(s)`);
  };

  const safetyTone =
    report.safetyScore >= 85
      ? "success"
      : report.safetyScore >= 65
        ? "warning"
        : "destructive";

  return (
    <>
      {/* Report Range & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3.5 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-foreground">
            Report Window
          </span>
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            value={[String(windowDays)]}
            onValueChange={(vals) => {
              const next = Number(vals[0]);
              if (next === 1 || next === 7 || next === 30) {
                setWindowDays(next);
              }
            }}
            aria-label="Select report time window"
          >
            <ToggleGroupItem value="1" className="h-7 px-2.5 text-xs">
              24 Hours
            </ToggleGroupItem>
            <ToggleGroupItem value="7" className="h-7 px-2.5 text-xs">
              7 Days
            </ToggleGroupItem>
            <ToggleGroupItem value="30" className="h-7 px-2.5 text-xs">
              30 Days
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="border-border bg-card text-foreground hover:border-brand-border hover:bg-accent"
            onClick={handleExportDailyCsv}
            disabled={report.daily.length === 0}
          >
            <Download className="size-3.5" data-icon="inline-start" />
            Utilization CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="border-border bg-card text-foreground hover:border-brand-border hover:bg-accent"
            onClick={handleExportAlertsCsv}
            disabled={report.alerts.length === 0}
          >
            <Download className="size-3.5" data-icon="inline-start" />
            Alerts CSV
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : (
        <>
          {/* Executive Report KPIs */}
          <DetailMetricGrid
            items={[
              {
                label: "Safety Scorecard",
                value: `${report.safetyScore}/100 · ${report.safetyGrade}`,
                caption: `${report.safetyCounts.overspeed} overspeed · ${report.safetyCounts.harshBraking} harsh brake`,
                icon:
                  report.safetyScore >= 85 ? <ShieldCheck /> : <ShieldAlert />,
                tone: safetyTone,
              },
              {
                label: "Distance & Runtime",
                value: `${report.totalDistanceKm.toFixed(1)} km`,
                caption: `Drive ${formatMinutes(report.drivingMinutes)} · Idle ${formatMinutes(report.idleMinutes)}`,
                icon: <Route />,
                tone: "brand",
              },
              {
                label: "Fuel Efficiency",
                value:
                  report.kmPerFuelPct !== null
                    ? `${report.kmPerFuelPct} km/%`
                    : `${report.fuelConsumedPct}% used`,
                caption: `${report.fuelConsumedPct}% consumed · ${report.fuelEvents.length} event(s)`,
                icon: <Fuel />,
                tone: report.fuelEvents.some((e) => e.kind === "anomaly_drop")
                  ? "destructive"
                  : "success",
              },
              {
                label: "Alerts & Link SLA",
                value: `${openAlertsCount} open`,
                caption: `Loss ${report.packetLossPct}% · ${
                  report.avgNetworkLagMs != null
                    ? `Lag ${(report.avgNetworkLagMs / 1000).toFixed(1)}s`
                    : `${report.packetCount} pkts`
                }`,
                icon: <Bell />,
                tone: openAlertsCount > 0 ? "warning" : "info",
              },
            ]}
          />

          {/* Daily Utilization Chart + Breakdown Table */}
          <DetailSection
            title="Daily Fleet Utilization & Speed Report"
            description={`Aggregated from ${report.packetCount} telemetry packets over the last ${windowDays === 1 ? "24 hours" : `${windowDays} days`}.`}
            icon={<BarChart3 />}
            tone="brand"
            actions={
              <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                Max {report.maxSpeedKmh} km/h · Avg {report.avgSpeedKmh} km/h
              </Badge>
            }
          >
            {report.daily.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface-sunken/40 px-4 py-10 text-center text-xs text-muted-foreground">
                No telemetry packets recorded for {bus.registration_number} in this period.
              </div>
            ) : (
              <div className="space-y-4">
                <ChartContainer
                  config={DAILY_CHART_CONFIG}
                  className="h-[260px] w-full aspect-auto"
                >
                  <ComposedChart
                    data={report.daily}
                    margin={{ top: 10, right: 6, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <YAxis
                      yAxisId="km"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <YAxis
                      yAxisId="speed"
                      orientation="right"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                      domain={[0, 100]}
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <ReferenceLine
                      yAxisId="speed"
                      y={75}
                      stroke="var(--destructive)"
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                    />
                    <Bar
                      yAxisId="km"
                      dataKey="distanceKm"
                      fill="var(--primary)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    />
                    <Line
                      yAxisId="speed"
                      type="monotone"
                      dataKey="avgSpeedKmh"
                      stroke="var(--info)"
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      yAxisId="speed"
                      type="monotone"
                      dataKey="maxSpeedKmh"
                      stroke="var(--warning)"
                      strokeWidth={1.8}
                      strokeDasharray="4 3"
                      dot={{ r: 2.5 }}
                    />
                  </ComposedChart>
                </ChartContainer>

                <div className="overflow-x-auto rounded-xl border border-border/80">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Date</TableHead>
                        <TableHead className="text-right text-xs">Distance</TableHead>
                        <TableHead className="text-right text-xs">Drive / Idle</TableHead>
                        <TableHead className="text-right text-xs">Avg / Max</TableHead>
                        <TableHead className="text-right text-xs">Fuel Used</TableHead>
                        <TableHead className="text-right text-xs">Violations</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.daily
                        .slice()
                        .reverse()
                        .map((day) => {
                          const violations =
                            day.overspeedCount +
                            day.doorMovingCount +
                            day.dtcEventCount;
                          return (
                            <TableRow key={day.date}>
                              <TableCell className="font-mono text-xs font-medium">
                                {day.date}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {day.distanceKm.toFixed(1)} km
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                                {formatMinutes(day.drivingMinutes)} /{" "}
                                {formatMinutes(day.idleMinutes)}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {day.avgSpeedKmh} / {day.maxSpeedKmh} km/h
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {day.fuelConsumedPct}%
                              </TableCell>
                              <TableCell className="text-right">
                                {violations > 0 ? (
                                  <Badge
                                    variant={
                                      day.doorMovingCount > 0 ||
                                      day.dtcEventCount > 0
                                        ? "destructive"
                                        : "warning"
                                    }
                                    className="font-mono text-[10px] tabular-nums"
                                  >
                                    {violations}
                                  </Badge>
                                ) : (
                                  <Badge variant="success" className="text-[10px]">
                                    Clean
                                  </Badge>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </DetailSection>

          {/* Stacked Drive vs Idle + Multi-Day Fuel Trajectory */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <DetailSection
              title="Driving vs. Engine Idling Breakdown"
              description="Daily productive driving minutes compared against stationary idling."
              icon={<Clock />}
              tone="info"
            >
              {report.daily.length === 0 ? (
                <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  No runtime data in this window.
                </div>
              ) : (
                <ChartContainer
                  config={DRIVE_IDLE_CHART_CONFIG}
                  className="h-[220px] w-full aspect-auto"
                >
                  <BarChart
                    data={report.daily}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="drivingMinutes"
                      stackId="runtime"
                      fill="var(--success)"
                      radius={[0, 0, 4, 4]}
                      maxBarSize={34}
                    />
                    <Bar
                      dataKey="idleMinutes"
                      stackId="runtime"
                      fill="var(--warning)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={34}
                    />
                  </BarChart>
                </ChartContainer>
              )}
            </DetailSection>

            <DetailSection
              title="Fuel Reserve Trajectory"
              description="Fuel tank trend across the window — refuel spikes and drops stand out visually."
              icon={<Fuel />}
              tone="success"
            >
              {fuelTrajectoryData.length < 2 ? (
                <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  At least 2 fuel readings are needed to plot the tank curve.
                </div>
              ) : (
                <ChartContainer
                  config={FUEL_TRAJECTORY_CONFIG}
                  className="h-[220px] w-full aspect-auto"
                >
                  <AreaChart
                    data={fuelTrajectoryData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id={`${gradPrefix}-fuel-curve`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor="var(--success)"
                          stopOpacity={0.35}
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
                      domain={[0, 100]}
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ReferenceLine
                      y={20}
                      stroke="var(--destructive)"
                      strokeDasharray="4 4"
                      strokeOpacity={0.7}
                    />
                    <Area
                      type="monotone"
                      dataKey="fuel"
                      stroke="var(--success)"
                      fill={`url(#${gradPrefix}-fuel-curve)`}
                      strokeWidth={2.2}
                    />
                  </AreaChart>
                </ChartContainer>
              )}
            </DetailSection>
          </div>

          {/* 5-Axis Driver & Vehicle Health Radar + Alerts Distribution Donut */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <DetailSection
              title="5-Axis Safety & Health Profile"
              description="Balanced score across speed, braking, door safety, RPM economy, and ECU health."
              icon={<RadarIcon />}
              tone={safetyTone}
              actions={
                <Badge variant={safetyTone} className="font-mono text-xs tabular-nums">
                  {report.safetyScore}/100 · {report.safetyGrade}
                </Badge>
              }
            >
              <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <ChartContainer
                    config={SAFETY_RADAR_CONFIG}
                    className="h-[225px] w-full aspect-auto"
                  >
                    <RadarChart data={safetyRadarData} outerRadius="72%">
                      <PolarGrid />
                      <PolarAngleAxis dataKey="axis" fontSize={11} />
                      <PolarRadiusAxis
                        angle={90}
                        domain={[0, 100]}
                        tick={false}
                        axisLine={false}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Radar
                        dataKey="score"
                        stroke="var(--primary)"
                        fill="var(--primary)"
                        fillOpacity={0.28}
                        strokeWidth={2}
                      />
                    </RadarChart>
                  </ChartContainer>
                </div>

                <div className="relative flex h-[155px] items-center justify-center sm:col-span-4">
                  <ChartContainer
                    config={SAFETY_RADAR_CONFIG}
                    className="h-full w-full aspect-auto"
                  >
                    <RadialBarChart
                      data={safetyGaugeData}
                      startAngle={90}
                      endAngle={-270}
                      innerRadius="68%"
                      outerRadius="98%"
                      barSize={12}
                    >
                      <PolarAngleAxis
                        type="number"
                        domain={[0, 100]}
                        angleAxisId={0}
                        tick={false}
                      />
                      <RadialBar
                        dataKey="score"
                        cornerRadius={8}
                        background={{ fill: "var(--muted)" }}
                        isAnimationActive={false}
                      />
                    </RadialBarChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-foreground">
                      {report.safetyGrade}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {report.safetyScore}/100
                    </span>
                  </div>
                </div>
              </div>
            </DetailSection>

            <DetailSection
              title="Alerts Distribution by Category"
              description="Breakdown of safety, mechanical, electrical, and fuel exceptions."
              icon={<PieChartIcon />}
              tone={report.alerts.length > 0 ? "warning" : "success"}
              actions={
                <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                  {report.alerts.length} total
                </Badge>
              }
            >
              {alertBreakdownData.length === 0 ? (
                <div className="flex h-[225px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-sunken/40 text-center">
                  <ShieldCheck className="size-6 text-success" />
                  <p className="text-xs font-semibold text-foreground">
                    Zero Alerts Recorded
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    No safety or mechanical exceptions occurred in this window.
                  </p>
                </div>
              ) : (
                <div className="relative h-[225px] w-full">
                  <ChartContainer
                    config={ALERT_PIE_CONFIG}
                    className="h-full w-full aspect-auto"
                  >
                    <PieChart>
                      <ChartTooltip content={<ChartTooltipContent nameKey="key" />} />
                      <ChartLegend content={<ChartLegendContent nameKey="key" />} />
                      <Pie
                        data={alertBreakdownData}
                        dataKey="value"
                        nameKey="key"
                        innerRadius={52}
                        outerRadius={78}
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        {alertBreakdownData.map((entry) => (
                          <Cell key={entry.key} fill={entry.fill} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
                    <span className="font-mono text-xl font-extrabold tabular-nums text-foreground">
                      {report.alerts.length}
                    </span>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Alerts
                    </span>
                  </div>
                </div>
              )}
            </DetailSection>
          </div>

          {/* Driver Behavior, Fuel Events & DTC Recurrence */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <DetailSection
              title="Driver Safety & Fuel Anomalies"
              description="Threshold violations, refuels, and stationary fuel-drop detection."
              icon={<Gauge />}
              tone={safetyTone}
            >
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      label: "Overspeed (≥75)",
                      value: report.safetyCounts.overspeed,
                      warn: report.safetyCounts.overspeed > 0,
                    },
                    {
                      label: "Door Open Moving",
                      value: report.safetyCounts.doorOpenMoving,
                      critical: report.safetyCounts.doorOpenMoving > 0,
                    },
                    {
                      label: "Harsh Braking",
                      value: report.safetyCounts.harshBraking,
                      warn: report.safetyCounts.harshBraking > 0,
                    },
                    {
                      label: "High RPM (≥2800)",
                      value: report.safetyCounts.highRpm,
                      warn: report.safetyCounts.highRpm > 0,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={cn(
                        "flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs",
                        item.critical
                          ? "border-destructive/35 bg-destructive-subtle/40"
                          : item.warn
                            ? "border-warning/35 bg-warning-subtle/40"
                            : "border-border/80 bg-surface-sunken/40"
                      )}
                    >
                      <span className="font-medium text-foreground/90">
                        {item.label}
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <h4 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Fuel Refuel &amp; Drop Log ({report.fuelEvents.length})
                  </h4>
                  {report.fuelEvents.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border bg-surface-sunken/35 px-3 py-3 text-center text-xs text-muted-foreground">
                      No refuel jumps or stationary fuel drops detected.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {report.fuelEvents.slice(0, 6).map((evt) => (
                        <div
                          key={evt.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {evt.kind === "refuel" ? (
                              <TrendingUp className="size-3.5 shrink-0 text-success" />
                            ) : (
                              <TrendingDown className="size-3.5 shrink-0 text-destructive" />
                            )}
                            <div className="min-w-0">
                              <span className="block font-semibold text-foreground">
                                {evt.kind === "refuel"
                                  ? `Refuel (+${evt.deltaPct}%)`
                                  : `Stationary Drop (${evt.deltaPct}%)`}
                              </span>
                              <span className="block font-mono text-[11px] text-muted-foreground">
                                {evt.fromPct}% → {evt.toPct}% ·{" "}
                                {formatDateTime(evt.recordedAt)}
                              </span>
                            </div>
                          </div>
                          <Badge
                            variant={
                              evt.kind === "refuel" ? "success" : "destructive"
                            }
                            className="text-[10px]"
                          >
                            {evt.kind === "refuel" ? "Refuel" : "Inspect"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </DetailSection>

            <DetailSection
              title="DTC Fault Recurrence"
              description="Diagnostic trouble codes observed across packets in this window."
              icon={<AlertTriangle />}
              tone={report.dtcHistory.length > 0 ? "destructive" : "success"}
              actions={
                <Badge
                  variant={report.dtcHistory.length > 0 ? "destructive" : "success"}
                  className="font-mono text-[10px] tabular-nums"
                >
                  {report.dtcHistory.length} unique
                </Badge>
              }
            >
              {report.dtcHistory.length === 0 ? (
                <div className="flex h-full min-h-[180px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-sunken/35 px-4 py-8 text-center">
                  <CheckCircle2 className="size-6 text-success" />
                  <p className="text-xs font-semibold text-foreground">
                    Zero ECU Faults Recorded
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    All powertrain and electrical controllers reported healthy across {report.packetCount} packets.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {report.dtcHistory.map((dtc) => (
                    <div
                      key={dtc.code}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-background px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {dtc.code}
                          </span>
                          <Badge
                            variant={
                              dtc.activeInLatest ? "destructive" : "secondary"
                            }
                            className="text-[10px]"
                          >
                            {dtc.activeInLatest ? "Active Now" : "Cleared"}
                          </Badge>
                        </div>
                        <span className="block text-[11px] text-muted-foreground">
                          First {formatDateTime(dtc.firstSeen)} · Last{" "}
                          {formatDateTime(dtc.lastSeen)}
                        </span>
                      </div>
                      <Badge variant="outline" className="font-mono text-xs tabular-nums">
                        {dtc.count}×
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </DetailSection>
          </div>

          {/* Incident & Violation Hotspot Map */}
          {geoAlerts.length > 0 && (
            <DetailSection
              title="Incident & Violation Hotspot Map"
              description={`${geoAlerts.length} geo-tagged safety, mechanical, and fuel exception(s) plotted where they occurred.`}
              icon={<MapPin />}
              tone="destructive"
              contentClassName="p-0"
              actions={
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  className="border-border bg-card text-foreground"
                  onClick={fitHotspots}
                >
                  <LocateFixed className="size-3.5" data-icon="inline-start" />
                  Fit Hotspots
                </Button>
              }
            >
              <div className="relative h-[320px] w-full bg-surface-sunken">
                <GoogleMapView
                  mapRef={hotspotMapRef}
                  defaultCenter={{
                    lat: geoAlerts[0].latitude!,
                    lng: geoAlerts[0].longitude!,
                  }}
                  defaultZoom={13}
                  onMapReady={() => setHotspotMapReady(true)}
                >
                  {geoAlerts.map((alert) => {
                    const isFocused = selectedHotspotId === alert.id;
                    return (
                      <MapMarker
                        key={`hot-${alert.id}`}
                        position={{ lat: alert.latitude!, lng: alert.longitude! }}
                        anchor="bottom"
                        zIndex={isFocused ? 30 : alert.severity === "critical" ? 20 : 12}
                        clickable
                        onClick={() => setSelectedHotspotId(alert.id)}
                      >
                        <div
                          className={cn(
                            "flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-elevated transition-transform",
                            isFocused && "scale-110 ring-2 ring-primary/40",
                            alert.severity === "critical"
                              ? "border-destructive bg-destructive text-destructive-foreground"
                              : "border-warning bg-warning text-warning-foreground"
                          )}
                        >
                          <AlertTriangle className="size-3" />
                          <span className="max-w-[110px] truncate">
                            {ALERT_TYPE_META[alert.alertType]?.label ?? alert.title}
                          </span>
                        </div>
                      </MapMarker>
                    );
                  })}
                </GoogleMapView>

                {selectedHotspot && (
                  <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex w-[290px] flex-col gap-1.5 rounded-xl border border-border bg-card/95 p-3 text-xs shadow-elevated backdrop-blur-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Badge
                          variant={
                            selectedHotspot.severity === "critical"
                              ? "destructive"
                              : "warning"
                          }
                          className="mb-1 h-4 px-1.5 text-[10px] capitalize"
                        >
                          {selectedHotspot.severity}
                        </Badge>
                        <p className="font-semibold text-foreground">
                          {selectedHotspot.title}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedHotspotId(null)}
                        aria-label="Close hotspot card"
                        className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {selectedHotspot.description}
                    </p>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {formatDateTime(selectedHotspot.recordedAt)} ·{" "}
                      {selectedHotspot.latitude!.toFixed(4)},{" "}
                      {selectedHotspot.longitude!.toFixed(4)}
                    </span>
                  </div>
                )}
              </div>
            </DetailSection>
          )}

          {/* Alerts & Incidents Inbox */}
          <DetailSection
            title="Telemetry Alerts & Incidents Inbox"
            description="Automated exceptions triggered by CAN thresholds, safety rules, and DTC faults."
            icon={<Bell />}
            tone={openAlertsCount > 0 ? "warning" : "info"}
            actions={
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                value={[alertFilter]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (
                    next === "all" ||
                    next === "open" ||
                    next === "critical" ||
                    next === "warning"
                  ) {
                    setAlertFilter(next);
                  }
                }}
                aria-label="Filter telemetry alerts"
              >
                <ToggleGroupItem value="all" className="h-7 px-2 text-[11px]">
                  All ({report.alerts.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="open" className="h-7 px-2 text-[11px]">
                  Open ({openAlertsCount})
                </ToggleGroupItem>
                <ToggleGroupItem value="critical" className="h-7 px-2 text-[11px]">
                  Critical
                </ToggleGroupItem>
                <ToggleGroupItem value="warning" className="h-7 px-2 text-[11px]">
                  Warning
                </ToggleGroupItem>
              </ToggleGroup>
            }
          >
            {filteredAlerts.length === 0 ? (
              <div className="flex min-h-[150px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-sunken/35 px-4 py-8 text-center">
                <ShieldCheck className="size-6 text-success" />
                <p className="text-xs font-semibold text-foreground">
                  No alerts match this filter
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Incoming CAN packets are continuously evaluated for safety and mechanical exceptions.
                </p>
              </div>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {filteredAlerts.map((alert) => {
                  const isBusy = busyAlertId === alert.id;
                  const statusLabel = alert.resolvedAt
                    ? "Resolved"
                    : alert.acknowledgedAt
                      ? "Acknowledged"
                      : "Open";
                  return (
                    <div
                      key={alert.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-colors",
                        alert.resolvedAt
                          ? "border-border/60 bg-surface-sunken/35 opacity-75"
                          : alert.severity === "critical"
                            ? "border-destructive/30 bg-destructive-subtle/25"
                            : "border-warning/30 bg-warning-subtle/25"
                      )}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={
                              alert.severity === "critical"
                                ? "destructive"
                                : alert.severity === "warning"
                                  ? "warning"
                                  : "info"
                            }
                            className="h-4 px-1.5 text-[10px] capitalize"
                          >
                            {alert.severity}
                          </Badge>
                          <span className="font-semibold text-foreground">
                            {alert.title}
                          </span>
                          <Badge
                            variant={alert.resolvedAt ? "success" : "secondary"}
                            className="h-4 px-1.5 text-[10px]"
                          >
                            {statusLabel}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {alert.description}
                        </p>
                        <div className="flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3" />
                            {formatDateTime(alert.recordedAt)}
                          </span>
                        </div>
                      </div>

                      {alert.persisted && !alert.resolvedAt && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          {!alert.acknowledgedAt && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              className="border-border bg-card text-foreground"
                              disabled={isBusy}
                              onClick={() =>
                                void handleAlertAction(alert.id, "acknowledge")
                              }
                            >
                              Acknowledge
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="xs"
                            variant="primary"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAlertAction(alert.id, "resolve")
                            }
                          >
                            <Check className="size-3" data-icon="inline-start" />
                            Resolve
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </DetailSection>
        </>
      )}
    </>
  );
}
