import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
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
  RadialBar,
  RadialBarChart,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { supabase } from "@/integrations/supabase/client";
import { useAccess } from "@/core/access/useAccess";
import { FEATURES, PERMISSIONS } from "@/core/access/registry";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { getBusTelemetryStatus } from "@/features/buses/services/busTelemetryService";
import { ROUTES } from "@/navigation/routes";
import { notify } from "@/core/notifications/notificationService";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { DetailMetricGrid, DetailSection } from "@/components/master-detail";
import { DashboardOperationsMap } from "./components/DashboardOperationsMap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { IBusTelemetryLatest } from "@/shared/types/bus";
import type { IRoute } from "@/shared/types/route";
import type { IStop } from "@/shared/types/stop";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  Bus,
  CheckCircle2,
  Clock,
  Gauge,
  LayoutDashboard,
  MapPin,
  PieChart as PieChartIcon,
  RefreshCw,
  Route as RouteIcon,
  ShieldCheck,
  Warehouse,
} from "lucide-react";

interface DashboardBusRow {
  id: string;
  registration_number: string;
  organization_id: string | null;
  region_id: string | null;
  depot_id: string | null;
  active: boolean | null;
  created_at: string;
}

interface DashboardRegionRow {
  id: string;
  name: string;
  organization_id: string;
}

interface DashboardDepotRow {
  id: string;
  name: string;
  region_id: string;
  organization_id: string;
}

interface DashboardOrgRow {
  id: string;
  name: string;
  active: boolean | null;
}

interface DashboardDailySummaryRow {
  bus_id: string;
  summary_date: string;
  distance_km: number | string | null;
  avg_speed_kmh: number | string | null;
  overspeed_count: number | null;
  dtc_event_count: number | null;
}

interface DashboardAlertRow {
  id: string;
  bus_id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string | null;
  latitude?: number | null;
  longitude?: number | null;
  recorded_at: string;
  resolved_at: string | null;
}

const FLEET_STATUS_CONFIG = {
  moving: { label: "Moving", color: "var(--success)" },
  idle: { label: "Idle", color: "var(--info)" },
  fault: { label: "Fault", color: "var(--destructive)" },
  offline: { label: "Offline", color: "var(--warning)" },
  none: { label: "No Signal", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

const DAILY_ACTIVITY_CONFIG = {
  distanceKm: { label: "Fleet Distance (km)", color: "var(--primary)" },
  avgSpeedKmh: { label: "Avg Speed (km/h)", color: "var(--info)" },
} satisfies ChartConfig;

const ONBOARDING_TREND_CONFIG = {
  routes: { label: "Routes Added", color: "var(--primary)" },
  buses: { label: "Buses Added", color: "var(--info)" },
} satisfies ChartConfig;

const TERRITORY_BAR_CONFIG = {
  buses: { label: "Buses", color: "var(--primary)" },
  routes: { label: "Routes", color: "var(--info)" },
  stops: { label: "Stops", color: "var(--success)" },
} satisfies ChartConfig;

const ROUTE_MIX_CONFIG = {
  count: { label: "Routes", color: "var(--primary)" },
} satisfies ChartConfig;

function isMissingTable(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || "").toLowerCase();
  const code = String((err as { code?: string })?.code || "");
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  );
}

function formatDayShort(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatMonthKey(isoTs: string): string {
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthKey: string): string {
  const d = new Date(`${monthKey}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return monthKey;
  return d.toLocaleDateString(undefined, {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

function ReadinessRing({
  label,
  percent,
  detail,
  colorVar,
}: {
  label: string;
  percent: number;
  detail: string;
  colorVar: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const config = useMemo<ChartConfig>(
    () => ({ pct: { label, color: colorVar } }),
    [colorVar, label]
  );
  const data = useMemo(
    () => [{ name: label, pct: clamped, fill: colorVar }],
    [clamped, colorVar, label]
  );

  return (
    <div className="flex flex-col items-center justify-between rounded-xl border border-border/80 bg-surface-sunken/35 px-3 py-3.5 text-center">
      <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </span>

      <div className="relative my-1 h-[126px] w-[140px]">
        <ChartContainer config={config} className="h-full w-full aspect-auto">
          <RadialBarChart
            data={data}
            startAngle={90}
            endAngle={-270}
            innerRadius="68%"
            outerRadius="98%"
            barSize={11}
          >
            <PolarAngleAxis
              type="number"
              domain={[0, 100]}
              angleAxisId={0}
              tick={false}
            />
            <RadialBar
              dataKey="pct"
              cornerRadius={8}
              background={{ fill: "var(--muted)" }}
              isAnimationActive={false}
            />
          </RadialBarChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-xl font-extrabold tabular-nums text-foreground">
            {clamped}%
          </span>
        </div>
      </div>

      <span className="truncate text-[11px] font-medium text-muted-foreground">
        {detail}
      </span>
    </div>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const gradPrefix = useId().replace(/:/g, "");
  const { user, can, hasFeature, scopeOf, isSuperAdmin, isRegularCustomer } =
    useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isPersonalScope =
    isRegularCustomer || scopeOf(PERMISSIONS.ROUTES_VIEW) === "own";
  const activeOrgId = isPersonalScope
    ? null
    : selectedOrganization?.id || user?.organization_id || user?.organization?.id || null;
  const userRegionId = !isSuperAdmin ? user?.region?.id || user?.region_id || null : null;
  const userDepotId = !isSuperAdmin ? user?.depot?.id || user?.depot_id || null : null;
  const personalOwnerIds = useMemo(
    () => [user?.user_id, user?.id].filter((id): id is string => Boolean(id)),
    [user?.user_id, user?.id]
  );

  const canUseITMS =
    isSuperAdmin ||
    (can(PERMISSIONS.BUSES_VIEW) &&
      hasFeature(FEATURES.ITMS) &&
      hasFeature(FEATURES.ITMS_LIVE_TELEMETRY));

  const scopeLabel = useMemo(() => {
    if (isPersonalScope) return "Personal Fleet & Route Command Center";
    if (selectedOrganization?.name) {
      return `${selectedOrganization.name} — Live Fleet, Routes & PAS Command Center`;
    }
    if (isSuperAdmin) return "Global Multi-Tenant Fleet & Transit Command Center";
    return "Transit Fleet, Route & Telemetry Command Center";
  }, [isPersonalScope, isSuperAdmin, selectedOrganization?.name]);

  const query = useQuery({
    queryKey: [
      "dashboard-analytics",
      isPersonalScope ? "own" : activeOrgId ?? "global",
      userRegionId ?? "",
      userDepotId ?? "",
      personalOwnerIds.join(","),
    ],
    staleTime: 30_000,
    queryFn: async () => {
      const since7Days = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      let busesQ = supabase
        .from("buses")
        .select(
          "id, registration_number, organization_id, region_id, depot_id, active, created_at"
        );
      let routesQ = supabase
        .from("routes")
        .select(
          "id, route_number, route_number_1, route_number_2, is_split_route, separation, source, destination, via, stops, organization_id, depot_id, version, return, created_at, created_by"
        )
        .neq("deleted", true);
      let stopsQ = supabase
        .from("stops")
        .select(
          "id, name, organization_id, depot_id, up_latitude, up_longitude, down_latitude, down_longitude, active, created_at"
        );
      let regionsQ = supabase
        .from("regions")
        .select("id, name, organization_id");
      let depotsQ = supabase
        .from("depots")
        .select("id, name, region_id, organization_id");
      const orgsQ =
        isSuperAdmin && !activeOrgId
          ? supabase.from("organizations").select("id, name, active")
          : Promise.resolve({ data: [] as DashboardOrgRow[], error: null });

      if (isPersonalScope) {
        if (personalOwnerIds.length > 0) {
          busesQ = busesQ.is("organization_id", null).in("created_by", personalOwnerIds);
          routesQ = routesQ.is("depot_id", null).in("created_by", personalOwnerIds);
          stopsQ = stopsQ.is("depot_id", null).in("created_by", personalOwnerIds);
        }
      } else {
        if (activeOrgId) {
          busesQ = busesQ.eq("organization_id", activeOrgId);
          routesQ = routesQ.eq("organization_id", activeOrgId);
          stopsQ = stopsQ.eq("organization_id", activeOrgId);
          regionsQ = regionsQ.eq("organization_id", activeOrgId);
          depotsQ = depotsQ.eq("organization_id", activeOrgId);
        }
        if (userDepotId) {
          busesQ = busesQ.eq("depot_id", userDepotId);
          routesQ = routesQ.eq("depot_id", userDepotId);
          stopsQ = stopsQ.eq("depot_id", userDepotId);
          depotsQ = depotsQ.eq("id", userDepotId);
          if (userRegionId) {
            regionsQ = regionsQ.eq("id", userRegionId);
          }
        } else if (userRegionId) {
          busesQ = busesQ.eq("region_id", userRegionId);
          regionsQ = regionsQ.eq("id", userRegionId);
          depotsQ = depotsQ.eq("region_id", userRegionId);
        }
      }

      const [busesRes, routesRes, stopsRes, regionsRes, depotsRes, orgsRes] =
        await Promise.all([
          busesQ,
          routesQ,
          stopsQ,
          isPersonalScope
            ? Promise.resolve({ data: [] as DashboardRegionRow[], error: null })
            : regionsQ,
          isPersonalScope
            ? Promise.resolve({ data: [] as DashboardDepotRow[], error: null })
            : depotsQ,
          orgsQ,
        ]);

      const buses = (busesRes.data ?? []) as DashboardBusRow[];
      const routes = (routesRes.data ?? []) as IRoute[];
      const stops = (stopsRes.data ?? []) as IStop[];
      const regions = (regionsRes.data ?? []) as DashboardRegionRow[];
      const depots = (depotsRes.data ?? []) as DashboardDepotRow[];
      const organizations = (orgsRes.data ?? []) as DashboardOrgRow[];

      const busIds = buses.map((b) => b.id);
      let latestTelemetry: IBusTelemetryLatest[] = [];
      let dailySummaries: DashboardDailySummaryRow[] = [];
      let openAlerts: DashboardAlertRow[] = [];

      if (canUseITMS && busIds.length > 0) {
        const [latestRes, summariesRes, alertsRes] = await Promise.all([
          supabase
            .from("bus_telemetry_latest")
            .select("*")
            .in("bus_id", busIds),
          supabase
            .from("bus_daily_summaries")
            .select(
              "bus_id, summary_date, distance_km, avg_speed_kmh, overspeed_count, dtc_event_count"
            )
            .in("bus_id", busIds)
            .gte("summary_date", since7Days)
            .order("summary_date", { ascending: true }),
          supabase
            .from("bus_telemetry_alerts")
            .select(
              "id, bus_id, severity, title, description, latitude, longitude, recorded_at, resolved_at"
            )
            .in("bus_id", busIds)
            .is("resolved_at", null)
            .order("recorded_at", { ascending: false })
            .limit(12),
        ]);

        if (!latestRes.error) {
          latestTelemetry = (latestRes.data ?? []) as IBusTelemetryLatest[];
        }
        if (!summariesRes.error) {
          dailySummaries = (summariesRes.data ?? []) as DashboardDailySummaryRow[];
        } else if (!isMissingTable(summariesRes.error)) {
          console.warn("[Dashboard] Failed fetching daily summaries:", summariesRes.error);
        }
        if (!alertsRes.error) {
          openAlerts = (alertsRes.data ?? []) as DashboardAlertRow[];
        } else if (!isMissingTable(alertsRes.error)) {
          console.warn("[Dashboard] Failed fetching telemetry alerts:", alertsRes.error);
        }
      }

      return {
        buses,
        routes,
        stops,
        regions,
        depots,
        organizations,
        latestTelemetry,
        dailySummaries,
        openAlerts,
      };
    },
  });

  const data = query.data;
  const busRegById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of data?.buses ?? []) {
      map.set(b.id, b.registration_number);
    }
    return map;
  }, [data?.buses]);

  const metrics = useMemo(() => {
    const buses = data?.buses ?? [];
    const routes = data?.routes ?? [];
    const stops = data?.stops ?? [];
    const depots = data?.depots ?? [];
    const orgs = data?.organizations ?? [];
    const latestList = data?.latestTelemetry ?? [];
    const dailyRows = data?.dailySummaries ?? [];
    const openAlerts = data?.openAlerts ?? [];

    const latestMap = new Map<string, IBusTelemetryLatest>();
    for (const row of latestList) latestMap.set(row.bus_id, row);

    const statusCounts = {
      moving: 0,
      idle: 0,
      fault: 0,
      offline: 0,
      none: 0,
    };
    let activeBuses = 0;
    for (const b of buses) {
      if (b.active !== false) activeBuses++;
      const s = getBusTelemetryStatus(latestMap.get(b.id));
      statusCounts[s]++;
    }

    const fleetStatusPie = [
      { key: "moving", name: "Moving", value: statusCounts.moving, fill: "var(--success)" },
      { key: "idle", name: "Idle", value: statusCounts.idle, fill: "var(--info)" },
      { key: "fault", name: "Fault", value: statusCounts.fault, fill: "var(--destructive)" },
      { key: "offline", name: "Offline", value: statusCounts.offline, fill: "var(--warning)" },
      { key: "none", name: "No Signal", value: statusCounts.none, fill: "var(--muted-foreground)" },
    ].filter((s) => s.value > 0);

    const mappedStops = stops.filter(
      (s) => s.up_latitude != null && s.up_longitude != null && s.up_latitude !== "" && s.up_longitude !== ""
    ).length;
    const gpsCoveragePct = stops.length > 0 ? (mappedStops / stops.length) * 100 : 0;

    let v2Outbound = 0;
    let v2Return = 0;
    let v1Outbound = 0;
    let v1Return = 0;
    for (const r of routes) {
      const isV1 = r.version === "1.0";
      const isRet = Boolean(r.return);
      if (isV1 && isRet) v1Return++;
      else if (isV1) v1Outbound++;
      else if (isRet) v2Return++;
      else v2Outbound++;
    }
    const v2Count = v2Outbound + v2Return;
    const v2AdoptionPct = routes.length > 0 ? (v2Count / routes.length) * 100 : 0;
    const activeFleetPct = buses.length > 0 ? (activeBuses / buses.length) * 100 : 0;

    const routeMixData = [
      { category: "V2 Outbound", count: v2Outbound, fill: "var(--primary)" },
      { category: "V2 Return", count: v2Return, fill: "var(--info)" },
      { category: "V1 Outbound", count: v1Outbound, fill: "var(--warning)" },
      { category: "V1 Return", count: v1Return, fill: "var(--muted-foreground)" },
    ];

    // 7-day fleet distance & average speed rollup
    const dayMap = new Map<
      string,
      { distanceKm: number; speedSum: number; speedCount: number }
    >();
    for (const row of dailyRows) {
      const cur = dayMap.get(row.summary_date) ?? {
        distanceKm: 0,
        speedSum: 0,
        speedCount: 0,
      };
      cur.distanceKm += Number(row.distance_km || 0);
      if (row.avg_speed_kmh != null) {
        cur.speedSum += Number(row.avg_speed_kmh);
        cur.speedCount += 1;
      }
      dayMap.set(row.summary_date, cur);
    }
    const dailyFleetActivity = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, agg]) => ({
        date,
        label: formatDayShort(date),
        distanceKm: Number(agg.distanceKm.toFixed(1)),
        avgSpeedKmh:
          agg.speedCount > 0
            ? Number((agg.speedSum / agg.speedCount).toFixed(1))
            : 0,
      }));

    // Fallback onboarding trend (monthly routes + buses added) when no daily telemetry summaries exist
    const monthMap = new Map<string, { routes: number; buses: number }>();
    for (const r of routes) {
      if (!r.created_at) continue;
      const k = formatMonthKey(r.created_at);
      const cur = monthMap.get(k) ?? { routes: 0, buses: 0 };
      cur.routes++;
      monthMap.set(k, cur);
    }
    for (const b of buses) {
      if (!b.created_at) continue;
      const k = formatMonthKey(b.created_at);
      const cur = monthMap.get(k) ?? { routes: 0, buses: 0 };
      cur.buses++;
      monthMap.set(k, cur);
    }
    const onboardingTrend = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([key, counts]) => ({
        label: formatMonthLabel(key),
        routes: counts.routes,
        buses: counts.buses,
      }));

    // Territory capacity comparison (Organizations when Global Super Admin, else Depots)
    const useOrgGrouping = isSuperAdmin && !activeOrgId && orgs.length > 0;
    const territoryComparison = (useOrgGrouping ? orgs : depots)
      .map((entity) => {
        const keyField = useOrgGrouping ? "organization_id" : "depot_id";
        return {
          name:
            entity.name.length > 14
              ? `${entity.name.slice(0, 13)}…`
              : entity.name,
          fullName: entity.name,
          buses: buses.filter((b) => b[keyField] === entity.id).length,
          routes: routes.filter((r) => r[keyField] === entity.id).length,
          stops: stops.filter((s) => s[keyField] === entity.id).length,
        };
      })
      .sort((a, b) => b.buses + b.routes + b.stops - (a.buses + a.routes + a.stops))
      .slice(0, 8);

    const recentRoutes = [...routes]
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 6);

    return {
      totalBuses: buses.length,
      activeBuses,
      onlineBuses: statusCounts.moving + statusCounts.idle,
      movingBuses: statusCounts.moving,
      faultBuses: statusCounts.fault,
      totalRoutes: routes.length,
      v2Count,
      returnCount: v2Return + v1Return,
      totalStops: stops.length,
      mappedStops,
      totalDepots: depots.length,
      totalOrgs: orgs.length,
      openAlerts,
      gpsCoveragePct,
      v2AdoptionPct,
      activeFleetPct,
      fleetStatusPie,
      dailyFleetActivity,
      onboardingTrend,
      territoryComparison,
      useOrgGrouping,
      routeMixData,
      recentRoutes,
    };
  }, [activeOrgId, data, isSuperAdmin]);

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await query.refetch();
      notify.success("Dashboard analytics refreshed");
    } catch {
      notify.error("Failed to refresh dashboard");
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <PageContainer className="max-w-none space-y-5">
      <PageHeader
        title="Command Center Dashboard"
        icon={<LayoutDashboard />}
        description={scopeLabel}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-border bg-card text-foreground hover:border-brand-border hover:bg-accent"
              onClick={() => navigate(ROUTES.BUSES)}
            >
              <Bus data-icon="inline-start" />
              Bus Registry
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-border bg-card text-foreground hover:border-brand-border hover:bg-accent"
              onClick={() =>
                navigate(isPersonalScope ? ROUTES.REGULAR_ROUTES : ROUTES.ROUTES)
              }
            >
              <RouteIcon data-icon="inline-start" />
              Routes
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing || query.isFetching}
            >
              <RefreshCw
                data-icon="inline-start"
                className={isRefreshing || query.isFetching ? "animate-spin" : ""}
              />
              Refresh
            </Button>
          </div>
        }
      />

      {query.isLoading ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Skeleton className="h-72 rounded-xl lg:col-span-8" />
            <Skeleton className="h-72 rounded-xl lg:col-span-4" />
          </div>
        </div>
      ) : (
        <>
          {/* Executive KPI Strip */}
          <DetailMetricGrid
            items={[
              {
                label: "Fleet Vehicles",
                value: metrics.totalBuses,
                caption: canUseITMS
                  ? `${metrics.onlineBuses} online (${metrics.movingBuses} moving)`
                  : `${metrics.activeBuses} active in service`,
                icon: <Bus />,
                tone: "brand",
              },
              {
                label: "Transit Routes",
                value: metrics.totalRoutes,
                caption: `${metrics.v2Count} V2 · ${metrics.returnCount} return corridors`,
                icon: <RouteIcon />,
                tone: "info",
              },
              {
                label: "Stop Directory",
                value: metrics.totalStops,
                caption: `${metrics.mappedStops} GPS mapped (${Math.round(metrics.gpsCoveragePct)}%)`,
                icon: <MapPin />,
                tone: metrics.gpsCoveragePct >= 80 ? "success" : "warning",
              },
              canUseITMS
                ? {
                    label: "Open Alerts & Faults",
                    value: metrics.openAlerts.length,
                    caption:
                      metrics.faultBuses > 0
                        ? `${metrics.faultBuses} bus(es) reporting DTCs`
                        : "All active ECUs healthy",
                    icon: <Bell />,
                    tone:
                      metrics.openAlerts.length > 0 || metrics.faultBuses > 0
                        ? "destructive"
                        : "success",
                  }
                : {
                    label: metrics.useOrgGrouping
                      ? "Organizations"
                      : "Operating Depots",
                    value: metrics.useOrgGrouping
                      ? metrics.totalOrgs
                      : metrics.totalDepots,
                    caption: "Active transit hierarchy",
                    icon: metrics.useOrgGrouping ? <Building2 /> : <Warehouse />,
                    tone: "neutral",
                  },
            ]}
          />

          {/* Hero Giant Operations & Geofence Map */}
          <DashboardOperationsMap
            regions={data?.regions ?? []}
            depots={data?.depots ?? []}
            buses={data?.buses ?? []}
            routes={data?.routes ?? []}
            stops={data?.stops ?? []}
            latestTelemetry={data?.latestTelemetry ?? []}
            openAlerts={data?.openAlerts ?? []}
            isPersonalScope={isPersonalScope}
            lockedRegionId={userRegionId}
            lockedDepotId={userDepotId}
            scopeTitle={
              selectedOrganization?.name ||
              (isSuperAdmin ? "All Organizations" : "Organization")
            }
          />

          {/* Row 1: Fleet Distance/Onboarding Trend + Live Fleet Telemetry Donut */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <DetailSection
              className="lg:col-span-8"
              title={
                metrics.dailyFleetActivity.length > 0
                  ? "7-Day Fleet Distance & Speed Activity"
                  : "Monthly Route & Fleet Onboarding"
              }
              description={
                metrics.dailyFleetActivity.length > 0
                  ? "Aggregated daily kilometers and average fleet speed from bus_daily_summaries."
                  : "New transit routes and vehicles registered over the last 6 active months."
              }
              icon={<Activity />}
              tone="brand"
            >
              {metrics.dailyFleetActivity.length > 0 ? (
                <ChartContainer
                  config={DAILY_ACTIVITY_CONFIG}
                  className="h-[260px] w-full aspect-auto"
                >
                  <ComposedChart
                    data={metrics.dailyFleetActivity}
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
                      yAxisId="spd"
                      orientation="right"
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      yAxisId="km"
                      dataKey="distanceKm"
                      fill="var(--primary)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={38}
                    />
                    <Line
                      yAxisId="spd"
                      type="monotone"
                      dataKey="avgSpeedKmh"
                      stroke="var(--info)"
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ChartContainer>
              ) : metrics.onboardingTrend.length > 0 ? (
                <ChartContainer
                  config={ONBOARDING_TREND_CONFIG}
                  className="h-[260px] w-full aspect-auto"
                >
                  <AreaChart
                    data={metrics.onboardingTrend}
                    margin={{ top: 10, right: 12, left: -14, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient
                        id={`${gradPrefix}-routes`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor="var(--primary)"
                          stopOpacity={0.32}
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
                      dataKey="label"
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
                    <ChartLegend content={<ChartLegendContent />} />
                    <Area
                      type="monotone"
                      dataKey="routes"
                      stroke="var(--primary)"
                      fill={`url(#${gradPrefix}-routes)`}
                      strokeWidth={2.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="buses"
                      stroke="var(--info)"
                      fill="var(--info)"
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ChartContainer>
              ) : (
                <div className="flex h-[260px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  No fleet activity recorded yet.
                </div>
              )}
            </DetailSection>

            <DetailSection
              className="lg:col-span-4"
              title="Live Fleet Status"
              description="Real-time telemetry health across registered vehicles."
              icon={<PieChartIcon />}
              tone="info"
              actions={
                <Button
                  type="button"
                  size="xs"
                  variant="neutral"
                  onClick={() => navigate(ROUTES.BUSES)}
                >
                  Inspect
                  <ArrowRight className="size-3" data-icon="inline-end" />
                </Button>
              }
            >
              {metrics.fleetStatusPie.length === 0 ? (
                <div className="flex h-[260px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-sunken/40 text-center">
                  <Bus className="size-6 text-muted-foreground" />
                  <p className="text-xs font-medium text-foreground">
                    No vehicles registered
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Add buses in Bus Registry to monitor live telemetry status.
                  </p>
                </div>
              ) : (
                <div className="relative h-[260px] w-full">
                  <ChartContainer
                    config={FLEET_STATUS_CONFIG}
                    className="h-full w-full aspect-auto"
                  >
                    <PieChart>
                      <ChartTooltip content={<ChartTooltipContent nameKey="key" />} />
                      <ChartLegend content={<ChartLegendContent nameKey="key" />} />
                      <Pie
                        data={metrics.fleetStatusPie}
                        dataKey="value"
                        nameKey="key"
                        innerRadius={58}
                        outerRadius={86}
                        paddingAngle={3}
                        strokeWidth={0}
                      >
                        {metrics.fleetStatusPie.map((entry) => (
                          <Cell key={entry.key} fill={entry.fill} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-foreground">
                      {metrics.totalBuses}
                    </span>
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Buses
                    </span>
                  </div>
                </div>
              )}
            </DetailSection>
          </div>

          {/* Row 2: Territory Capacity Comparison + Platform Readiness Rings */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <DetailSection
              className="lg:col-span-7"
              title={
                metrics.useOrgGrouping
                  ? "Organization Asset Comparison"
                  : "Depot Capacity Breakdown"
              }
              description="Buses, transit routes, and stops distributed across top operational units."
              icon={<BarChart3 />}
              tone="brand"
            >
              {metrics.territoryComparison.length === 0 ? (
                <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  No depot or organization hierarchy data available for this scope.
                </div>
              ) : (
                <ChartContainer
                  config={TERRITORY_BAR_CONFIG}
                  className="h-[240px] w-full aspect-auto"
                >
                  <BarChart
                    data={metrics.territoryComparison}
                    margin={{ top: 8, right: 8, left: -14, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="name"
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
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="buses"
                      fill="var(--primary)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      dataKey="routes"
                      fill="var(--info)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      dataKey="stops"
                      fill="var(--success)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                  </BarChart>
                </ChartContainer>
              )}
            </DetailSection>

            <DetailSection
              className="lg:col-span-5"
              title="Platform Readiness"
              description="GPS coverage, V2 engine adoption, and active fleet ratios."
              icon={<Gauge />}
              tone="success"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <ReadinessRing
                  label="GPS Stops"
                  percent={metrics.gpsCoveragePct}
                  detail={`${metrics.mappedStops}/${metrics.totalStops} mapped`}
                  colorVar="var(--success)"
                />
                <ReadinessRing
                  label="V2 Routes"
                  percent={metrics.v2AdoptionPct}
                  detail={`${metrics.v2Count}/${metrics.totalRoutes} V2`}
                  colorVar="var(--primary)"
                />
                <ReadinessRing
                  label="Active Fleet"
                  percent={metrics.activeFleetPct}
                  detail={`${metrics.activeBuses}/${metrics.totalBuses} active`}
                  colorVar="var(--info)"
                />
              </div>
            </DetailSection>
          </div>

          {/* Row 3: Route Engine & Direction Mix + Live Alerts / Recent Routes */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <DetailSection
              className="lg:col-span-5"
              title="Route Engine & Direction Mix"
              description="Distribution of V2 and V1 routes by outbound vs. return direction."
              icon={<RouteIcon />}
              tone="info"
            >
              {metrics.totalRoutes === 0 ? (
                <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken/40 text-xs text-muted-foreground">
                  No routes configured yet.
                </div>
              ) : (
                <ChartContainer
                  config={ROUTE_MIX_CONFIG}
                  className="h-[220px] w-full aspect-auto"
                >
                  <BarChart
                    data={metrics.routeMixData}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="category"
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
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {metrics.routeMixData.map((entry) => (
                        <Cell key={entry.category} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              )}
            </DetailSection>

            <DetailSection
              className="lg:col-span-7"
              title={
                metrics.openAlerts.length > 0
                  ? "Open Telemetry Alerts"
                  : "Recently Added Routes"
              }
              description={
                metrics.openAlerts.length > 0
                  ? "Unresolved CAN safety and mechanical exceptions across the fleet."
                  : "Latest transit corridors created in your active scope."
              }
              icon={metrics.openAlerts.length > 0 ? <Bell /> : <CheckCircle2 />}
              tone={metrics.openAlerts.length > 0 ? "warning" : "success"}
              actions={
                <Badge
                  variant={metrics.openAlerts.length > 0 ? "warning" : "success"}
                  className="font-mono text-[10px] tabular-nums"
                >
                  {metrics.openAlerts.length > 0
                    ? `${metrics.openAlerts.length} open`
                    : "0 open alerts"}
                </Badge>
              }
            >
              {metrics.openAlerts.length > 0 ? (
                <div className="space-y-2">
                  {metrics.openAlerts.slice(0, 5).map((alert) => (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() =>
                        navigate(`/home/buses?busId=${alert.bus_id}&tab=reports`)
                      }
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors hover:border-brand-border",
                        alert.severity === "critical"
                          ? "border-destructive/30 bg-destructive-subtle/20"
                          : "border-warning/30 bg-warning-subtle/20"
                      )}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={
                              alert.severity === "critical"
                                ? "destructive"
                                : "warning"
                            }
                            className="h-4 px-1.5 text-[10px] capitalize"
                          >
                            {alert.severity}
                          </Badge>
                          <span className="font-mono font-bold text-foreground">
                            {busRegById.get(alert.bus_id) ?? "Bus"}
                          </span>
                          <span className="truncate font-semibold text-foreground">
                            {alert.title}
                          </span>
                        </div>
                        {alert.description && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            {alert.description}
                          </p>
                        )}
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-muted-foreground">
                        <Clock className="size-3" />
                        {new Date(alert.recorded_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </button>
                  ))}
                </div>
              ) : metrics.recentRoutes.length > 0 ? (
                <div className="space-y-2">
                  {metrics.recentRoutes.slice(0, 5).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-background px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Badge variant="brand" className="font-mono shrink-0">
                          {r.route_number}
                        </Badge>
                        <span className="truncate font-medium text-foreground">
                          {r.source || "Origin"} → {r.destination || "Destination"}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px]">
                          {r.version === "1.0" ? "V1" : "V2"}
                        </Badge>
                        {r.return && (
                          <Badge variant="warning" className="text-[10px]">
                            Return
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-[200px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-sunken/40 text-center">
                  <ShieldCheck className="size-6 text-success" />
                  <p className="text-xs font-semibold text-foreground">
                    System Healthy
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    No open telemetry alerts or pending issues.
                  </p>
                </div>
              )}
            </DetailSection>
          </div>
        </>
      )}
    </PageContainer>
  );
}

export default DashboardPage;
