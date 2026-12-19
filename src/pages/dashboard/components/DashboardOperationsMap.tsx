import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { cn } from "cn";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import {
  MapCircle,
  MapDot,
  MapMarker,
  MapPolygon,
  MapPolyline,
} from "@/components/maps/MapOverlays";
import { BusMapMarker } from "@/components/common/BusMapMarker";
import { DetailSection } from "@/components/master-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { buildDepotTerritorySummaries } from "@/features/depots/utils/depotTerritory";
import { resolveRouteMapData } from "@/features/routes/utils/routeMapHelpers";
import { getBusTelemetryStatus } from "@/features/buses/services/busTelemetryService";
import {
  computePaddedGeofenceHull,
  type GeofenceShape,
  type GeoLatLng,
} from "@/lib/maps/geofenceGeometry";
import { fitMapBounds, flyToPoint } from "@/lib/maps/cameraUtils";
import { getMapSemanticColors, getMapSeriesPalette } from "@/lib/theme/mapColors";
import type { IBusTelemetryLatest } from "@/shared/types/bus";
import type { IRoute } from "@/shared/types/route";
import type { IStop } from "@/shared/types/stop";
import {
  AlertTriangle,
  BarChart3,
  Box,
  Bus,
  Gauge,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  Route as RouteIcon,
  Warehouse,
  X,
} from "lucide-react";

export interface OpsMapRegion {
  id: string;
  name: string;
  organization_id?: string | null;
}

export interface OpsMapDepot {
  id: string;
  name: string;
  region_id: string;
  organization_id?: string | null;
}

export interface OpsMapBus {
  id: string;
  registration_number: string;
  organization_id: string | null;
  region_id?: string | null;
  depot_id: string | null;
  active: boolean | null;
}

export interface OpsMapAlert {
  id: string;
  bus_id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string | null;
  latitude?: number | null;
  longitude?: number | null;
  recorded_at: string;
}

type DirectionFilter = "all" | "outbound" | "return";

type SelectedMapEntity =
  | { kind: "bus"; busId: string }
  | { kind: "route"; routeId: string }
  | { kind: "depot"; depotId: string }
  | { kind: "region"; regionId: string }
  | null;

interface DashboardOperationsMapProps {
  regions: OpsMapRegion[];
  depots: OpsMapDepot[];
  buses: OpsMapBus[];
  routes: IRoute[];
  stops: IStop[];
  latestTelemetry: IBusTelemetryLatest[];
  openAlerts: OpsMapAlert[];
  isPersonalScope: boolean;
  lockedRegionId?: string | null;
  lockedDepotId?: string | null;
  scopeTitle: string;
}

function collectShapePoints(shape: GeofenceShape): GeoLatLng[] {
  if (shape.kind === "polygon") return shape.vertices;
  return [shape.center];
}

export function DashboardOperationsMap({
  regions,
  depots,
  buses,
  routes,
  stops,
  latestTelemetry,
  openAlerts,
  isPersonalScope,
  lockedRegionId = null,
  lockedDepotId = null,
  scopeTitle,
}: DashboardOperationsMapProps) {
  const navigate = useNavigate();
  const mapRef = useRef<google.maps.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);

  // Cascading hierarchy & direction filters
  const [regionFilter, setRegionFilter] = useState<string>(
    lockedRegionId || "all"
  );
  const [depotFilter, setDepotFilter] = useState<string>(
    lockedDepotId || "all"
  );
  const [directionFilter, setDirectionFilter] =
    useState<DirectionFilter>("all");
  const [isExpanded, setIsExpanded] = useState(false);

  // Independent layer toggles
  const [showRegions, setShowRegions] = useState(true);
  const [showDepots, setShowDepots] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const [showStops, setShowStops] = useState(true);
  const [showBuses, setShowBuses] = useState(true);
  const [showAlerts, setShowAlerts] = useState(true);

  const [selectedEntity, setSelectedEntity] = useState<SelectedMapEntity>(null);

  const mapColors = useMemo(() => getMapSemanticColors(), []);
  const seriesPalette = useMemo(() => getMapSeriesPalette(), []);

  const effectiveRegionId =
    lockedRegionId || (regionFilter !== "all" ? regionFilter : null);
  const effectiveDepotId =
    lockedDepotId || (depotFilter !== "all" ? depotFilter : null);

  // Depots available inside the active region filter
  const visibleDepots = useMemo(() => {
    if (!effectiveRegionId) return depots;
    return depots.filter((d) => d.region_id === effectiveRegionId);
  }, [depots, effectiveRegionId]);

  const activeDepotIds = useMemo(() => {
    if (effectiveDepotId) return new Set([effectiveDepotId]);
    if (effectiveRegionId) return new Set(visibleDepots.map((d) => d.id));
    return null; // All org depots
  }, [effectiveDepotId, effectiveRegionId, visibleDepots]);

  const depotRegionMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of depots) map.set(d.id, d.region_id);
    return map;
  }, [depots]);

  const regionNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of regions) map.set(r.id, r.name);
    return map;
  }, [regions]);

  const depotNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of depots) map.set(d.id, d.name);
    return map;
  }, [depots]);

  const busRegById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of buses) map.set(b.id, b.registration_number);
    return map;
  }, [buses]);

  // Scope-filtered entities
  const filteredBuses = useMemo(() => {
    if (!activeDepotIds) return buses;
    return buses.filter((b) => b.depot_id && activeDepotIds.has(b.depot_id));
  }, [activeDepotIds, buses]);

  const filteredBusIdSet = useMemo(
    () => new Set(filteredBuses.map((b) => b.id)),
    [filteredBuses]
  );

  const filteredRoutes = useMemo(() => {
    return routes.filter((r) => {
      if (activeDepotIds && (!r.depot_id || !activeDepotIds.has(r.depot_id))) {
        return false;
      }
      if (directionFilter === "outbound" && r.return) return false;
      if (directionFilter === "return" && !r.return) return false;
      return true;
    });
  }, [activeDepotIds, directionFilter, routes]);

  const filteredStops = useMemo(() => {
    if (!activeDepotIds) return stops;
    return stops.filter((s) => s.depot_id && activeDepotIds.has(s.depot_id));
  }, [activeDepotIds, stops]);

  // Auto-computed Depot & Region Geofences using existing depotTerritory math + padded convex hulls
  const depotSummaries = useMemo(() => {
    if (isPersonalScope || depots.length === 0) return [];
    const targetDepots = effectiveDepotId
      ? depots.filter((d) => d.id === effectiveDepotId)
      : visibleDepots;
    return buildDepotTerritorySummaries({
      depots: targetDepots,
      regions,
      buses: filteredBuses,
      routes: filteredRoutes.map((r) => ({
        id: r.id,
        depot_id: r.depot_id ?? null,
        stops: r.stops,
      })),
      stops: filteredStops,
    });
  }, [
    depots,
    effectiveDepotId,
    filteredBuses,
    filteredRoutes,
    filteredStops,
    isPersonalScope,
    regions,
    visibleDepots,
  ]);

  const regionColorMap = useMemo(() => {
    const map = new Map<string, string>();
    regions.forEach((r, idx) => {
      map.set(r.id, seriesPalette[idx % seriesPalette.length] ?? mapColors.primary);
    });
    return map;
  }, [mapColors.primary, regions, seriesPalette]);

  const depotGeofences = useMemo(() => {
    return depotSummaries
      .map((summary, idx) => {
        const pts: GeoLatLng[] = summary.stopPoints.map((pt) => ({
          lat: pt.lat,
          lng: pt.lng,
        }));
        // Include live bus coords belonging to this depot if stops are sparse
        for (const t of latestTelemetry) {
          if (
            t.depot_id === summary.depotId &&
            t.latitude != null &&
            t.longitude != null &&
            Number.isFinite(Number(t.latitude)) &&
            Number.isFinite(Number(t.longitude))
          ) {
            pts.push({ lat: Number(t.latitude), lng: Number(t.longitude) });
          }
        }
        const shape = computePaddedGeofenceHull(pts, 450);
        if (!shape) return null;
        return {
          summary,
          shape,
          color:
            seriesPalette[idx % seriesPalette.length] ??
            regionColorMap.get(summary.regionId) ??
            mapColors.info,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [depotSummaries, latestTelemetry, mapColors.info, regionColorMap, seriesPalette]);

  const regionGeofences = useMemo(() => {
    if (isPersonalScope || regions.length === 0) return [];
    const targetRegions = effectiveRegionId
      ? regions.filter((r) => r.id === effectiveRegionId)
      : regions;

    return targetRegions
      .map((region) => {
        const regionDepots = depotGeofences.filter(
          (d) => d.summary.regionId === region.id
        );
        const pts: GeoLatLng[] = [];
        let busCount = 0;
        let routeCount = 0;
        let stopCount = 0;

        for (const d of regionDepots) {
          busCount += d.summary.busCount;
          routeCount += d.summary.routeCount;
          stopCount += d.summary.stopCount;
          for (const sp of d.summary.stopPoints) {
            pts.push({ lat: sp.lat, lng: sp.lng });
          }
          if (d.summary.centroid) {
            pts.push(d.summary.centroid);
          }
        }

        const shape = computePaddedGeofenceHull(pts, 900);
        if (!shape) return null;
        return {
          region,
          depotCount: regionDepots.length,
          busCount,
          routeCount,
          stopCount,
          shape,
          color: regionColorMap.get(region.id) ?? mapColors.primary,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [
    depotGeofences,
    effectiveRegionId,
    isPersonalScope,
    mapColors.primary,
    regionColorMap,
    regions,
  ]);

  // Resolved Route Polylines (instant stop-to-stop geometry — zero Directions API cost)
  const mappedRoutes = useMemo(() => {
    return filteredRoutes
      .map((route, idx) => {
        const resolved = resolveRouteMapData(route, stops);
        const positions: [number, number][] = resolved.stops
          .filter((s) => s.coordinates !== null)
          .map((s) => [s.coordinates!.longitude, s.coordinates!.latitude]);
        if (positions.length < 2) return null;
        const regId = route.depot_id ? depotRegionMap.get(route.depot_id) : null;
        const color =
          (regId ? regionColorMap.get(regId) : null) ??
          seriesPalette[idx % seriesPalette.length] ??
          mapColors.primary;
        return {
          route,
          resolved,
          positions,
          color,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [
    depotRegionMap,
    filteredRoutes,
    mapColors.primary,
    regionColorMap,
    seriesPalette,
    stops,
  ]);

  const mappedStopPins = useMemo(() => {
    return filteredStops
      .map((s) => {
        const lat = Number(s.up_latitude ?? s.down_latitude);
        const lng = Number(s.up_longitude ?? s.down_longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
          return null;
        }
        return { id: s.id, name: s.name, lat, lng, depotId: s.depot_id };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 400);
  }, [filteredStops]);

  const mappedBusPins = useMemo(() => {
    return latestTelemetry
      .filter(
        (t) =>
          filteredBusIdSet.has(t.bus_id) &&
          t.latitude != null &&
          t.longitude != null &&
          Number.isFinite(Number(t.latitude)) &&
          Number.isFinite(Number(t.longitude))
      )
      .map((t) => ({
        busId: t.bus_id,
        registration: busRegById.get(t.bus_id) ?? "Bus",
        lat: Number(t.latitude),
        lng: Number(t.longitude),
        speedKmh: t.speed_kmh != null ? Number(t.speed_kmh) : null,
        headingDeg: t.heading_deg != null ? Number(t.heading_deg) : null,
        status: getBusTelemetryStatus(t),
        hasFault: Array.isArray(t.dtc_codes) && t.dtc_codes.length > 0,
        fuelPct: t.fuel_level_pct != null ? Number(t.fuel_level_pct) : null,
      }));
  }, [busRegById, filteredBusIdSet, latestTelemetry]);

  const mappedAlertPins = useMemo(() => {
    return openAlerts
      .filter(
        (a) =>
          filteredBusIdSet.has(a.bus_id) &&
          a.latitude != null &&
          a.longitude != null &&
          Number.isFinite(Number(a.latitude)) &&
          Number.isFinite(Number(a.longitude))
      )
      .map((a) => ({
        ...a,
        registration: busRegById.get(a.bus_id) ?? "Bus",
        lat: Number(a.latitude),
        lng: Number(a.longitude),
      }));
  }, [busRegById, filteredBusIdSet, openAlerts]);

  const fitPoints = useMemo<GeoLatLng[]>(() => {
    const pts: GeoLatLng[] = [];
    if (!isPersonalScope && showRegions) {
      for (const rf of regionGeofences) pts.push(...collectShapePoints(rf.shape));
    }
    if (!isPersonalScope && showDepots) {
      for (const df of depotGeofences) pts.push(...collectShapePoints(df.shape));
    }
    if (showRoutes) {
      for (const mr of mappedRoutes) {
        for (const [lng, lat] of mr.positions) pts.push({ lat, lng });
      }
    }
    if (!isPersonalScope && showBuses) {
      for (const b of mappedBusPins) pts.push({ lat: b.lat, lng: b.lng });
    }
    if (!isPersonalScope && showAlerts) {
      for (const a of mappedAlertPins) pts.push({ lat: a.lat, lng: a.lng });
    }
    if (showStops && (isPersonalScope || pts.length === 0)) {
      for (const s of mappedStopPins) pts.push({ lat: s.lat, lng: s.lng });
    }
    return pts;
  }, [
    depotGeofences,
    isPersonalScope,
    mappedAlertPins,
    mappedBusPins,
    mappedRoutes,
    mappedStopPins,
    regionGeofences,
    showAlerts,
    showBuses,
    showDepots,
    showRegions,
    showRoutes,
    showStops,
  ]);

  const fitView = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapReady || fitPoints.length === 0) return;
    if (fitPoints.length === 1) {
      flyToPoint(map, fitPoints[0], 14, 450);
      return;
    }
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const pt of fitPoints) {
      if (pt.lat < minLat) minLat = pt.lat;
      if (pt.lat > maxLat) maxLat = pt.lat;
      if (pt.lng < minLng) minLng = pt.lng;
      if (pt.lng > maxLng) maxLng = pt.lng;
    }
    fitMapBounds(
      map,
      { north: maxLat, south: minLat, east: maxLng, west: minLng },
      { padding: 54, maxZoom: 15 }
    );
  }, [fitPoints, mapReady]);

  useEffect(() => {
    fitView();
  }, [fitView]);

  const regionSelectItems = useMemo(
    () => [
      { value: "all", label: `All Regions (${regions.length})` },
      ...regions.map((r) => ({ value: r.id, label: r.name })),
    ],
    [regions]
  );

  const depotSelectItems = useMemo(
    () => [
      { value: "all", label: `All Depots (${visibleDepots.length})` },
      ...visibleDepots.map((d) => ({ value: d.id, label: d.name })),
    ],
    [visibleDepots]
  );

  const activeScopeBreadcrumb = useMemo(() => {
    if (isPersonalScope) return "Personal Fleet";
    const parts: string[] = [scopeTitle];
    if (effectiveRegionId) {
      parts.push(regionNameMap.get(effectiveRegionId) ?? "Region");
    }
    if (effectiveDepotId) {
      parts.push(depotNameMap.get(effectiveDepotId) ?? "Depot");
    }
    return parts.join(" / ");
  }, [
    depotNameMap,
    effectiveDepotId,
    effectiveRegionId,
    isPersonalScope,
    regionNameMap,
    scopeTitle,
  ]);

  const selectedBus =
    selectedEntity?.kind === "bus"
      ? mappedBusPins.find((b) => b.busId === selectedEntity.busId) ?? null
      : null;
  const selectedRoute =
    selectedEntity?.kind === "route"
      ? mappedRoutes.find((r) => r.route.id === selectedEntity.routeId) ?? null
      : null;
  const selectedDepotFence =
    selectedEntity?.kind === "depot"
      ? depotGeofences.find((d) => d.summary.depotId === selectedEntity.depotId) ??
        null
      : null;
  const selectedRegionFence =
    selectedEntity?.kind === "region"
      ? regionGeofences.find((r) => r.region.id === selectedEntity.regionId) ??
        null
      : null;

  const hasAnyGeo = isPersonalScope
    ? mappedRoutes.length > 0 || mappedStopPins.length > 0
    : regionGeofences.length > 0 ||
      depotGeofences.length > 0 ||
      mappedRoutes.length > 0 ||
      mappedStopPins.length > 0 ||
      mappedBusPins.length > 0 ||
      mappedAlertPins.length > 0;

  return (
    <DetailSection
      title={
        isPersonalScope
          ? "Routes & Stops Network Map"
          : "Live Transit Operations & Geofence Map"
      }
      description={
        isPersonalScope
          ? `${mappedRoutes.length} mapped route(s) · ${mappedStopPins.length} mapped stop(s)`
          : `${regionGeofences.length} region fence(s) · ${depotGeofences.length} depot fence(s) · ${mappedRoutes.length} route(s) · ${mappedBusPins.length} live bus(es)`
      }
      icon={<MapIcon />}
      tone="brand"
      contentClassName="p-0"
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          {fitPoints.length > 0 && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="border-border bg-card text-foreground"
              onClick={fitView}
            >
              <LocateFixed className="size-3.5" data-icon="inline-start" />
              Fit View
            </Button>
          )}
          <Button
            type="button"
            size="xs"
            variant={isExpanded ? "primary" : "outline"}
            className={
              isExpanded ? undefined : "border-border bg-card text-foreground"
            }
            onClick={() => setIsExpanded((v) => !v)}
          >
            {isExpanded ? (
              <Minimize2 className="size-3.5" data-icon="inline-start" />
            ) : (
              <Maximize2 className="size-3.5" data-icon="inline-start" />
            )}
            {isExpanded ? "Compact Map" : "Giant Map"}
          </Button>
        </div>
      }
    >
      {/* Cascading Scope Filter Bar + Layer Toggles */}
      <div className="flex flex-col gap-2.5 border-b border-border/80 bg-surface-sunken/50 px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Scope Hierarchy Selectors */}
          <div className="flex flex-wrap items-center gap-2">
            {!isPersonalScope && regions.length > 0 && (
              <div className="w-[180px]">
                <Select
                  value={effectiveRegionId ?? "all"}
                  onValueChange={(val) => {
                    if (!val) return;
                    setRegionFilter(val);
                    setDepotFilter("all");
                    setSelectedEntity(null);
                  }}
                  items={regionSelectItems}
                  disabled={Boolean(lockedRegionId || lockedDepotId)}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Filter map by region"
                    className="h-7 w-full bg-card text-xs"
                  >
                    <SelectValue>
                      {(val: string | null) =>
                        val && val !== "all"
                          ? regionNameMap.get(val) ?? val
                          : `All Regions (${regions.length})`
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {regionSelectItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            )}

            {!isPersonalScope && depots.length > 0 && (
              <div className="w-[185px]">
                <Select
                  value={effectiveDepotId ?? "all"}
                  onValueChange={(val) => {
                    if (!val) return;
                    setDepotFilter(val);
                    setSelectedEntity(null);
                  }}
                  items={depotSelectItems}
                  disabled={Boolean(lockedDepotId)}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Filter map by depot"
                    className="h-7 w-full bg-card text-xs"
                  >
                    <SelectValue>
                      {(val: string | null) =>
                        val && val !== "all"
                          ? depotNameMap.get(val) ?? val
                          : `All Depots (${visibleDepots.length})`
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {depotSelectItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Route Direction Filter */}
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={[directionFilter]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "all" || next === "outbound" || next === "return") {
                  setDirectionFilter(next);
                }
              }}
              aria-label="Filter routes by direction"
            >
              <ToggleGroupItem value="all" className="h-7 px-2 text-[11px]">
                All Routes
              </ToggleGroupItem>
              <ToggleGroupItem value="outbound" className="h-7 px-2 text-[11px]">
                Outbound
              </ToggleGroupItem>
              <ToggleGroupItem value="return" className="h-7 px-2 text-[11px]">
                Return
              </ToggleGroupItem>
            </ToggleGroup>

            {(!lockedRegionId && (regionFilter !== "all" || depotFilter !== "all")) && (
              <Button
                type="button"
                size="xs"
                variant="neutral"
                onClick={() => {
                  setRegionFilter("all");
                  setDepotFilter("all");
                  setSelectedEntity(null);
                }}
              >
                <RotateCcw className="size-3" data-icon="inline-start" />
                Org Scope
              </Button>
            )}
          </div>

          {/* 6 Independent Layer Toggles */}
          <div className="flex flex-wrap items-center gap-1">
            {!isPersonalScope && (
              <>
                <Button
                  type="button"
                  size="xs"
                  variant={showRegions ? "primary" : "neutral"}
                  onClick={() => setShowRegions((v) => !v)}
                >
                  <Box className="size-3" data-icon="inline-start" />
                  Regions ({regionGeofences.length})
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={showDepots ? "primary" : "neutral"}
                  onClick={() => setShowDepots((v) => !v)}
                >
                  <Warehouse className="size-3" data-icon="inline-start" />
                  Depots ({depotGeofences.length})
                </Button>
              </>
            )}
            <Button
              type="button"
              size="xs"
              variant={showRoutes ? "primary" : "neutral"}
              onClick={() => setShowRoutes((v) => !v)}
            >
              <RouteIcon className="size-3" data-icon="inline-start" />
              Routes ({mappedRoutes.length})
            </Button>
            <Button
              type="button"
              size="xs"
              variant={showStops ? "primary" : "neutral"}
              onClick={() => setShowStops((v) => !v)}
            >
              <MapPin className="size-3" data-icon="inline-start" />
              Stops ({mappedStopPins.length})
            </Button>
            {!isPersonalScope && (
              <>
                <Button
                  type="button"
                  size="xs"
                  variant={showBuses ? "primary" : "neutral"}
                  onClick={() => setShowBuses((v) => !v)}
                >
                  <Bus className="size-3" data-icon="inline-start" />
                  Buses ({mappedBusPins.length})
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={showAlerts ? "primary" : "neutral"}
                  onClick={() => setShowAlerts((v) => !v)}
                >
                  <AlertTriangle className="size-3" data-icon="inline-start" />
                  Alerts ({mappedAlertPins.length})
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Giant Map Canvas */}
      <div
        className={cn(
          "relative w-full bg-surface-sunken transition-[height] duration-200",
          isExpanded ? "h-[74vh] min-h-[580px]" : "h-[460px]"
        )}
      >
        {!hasAnyGeo ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <MapIcon className="size-8 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">
              {isPersonalScope
                ? "No Mapped Routes or Stops Yet"
                : "No Mapped Territory or GPS Data in Current Scope"}
            </p>
            <p className="max-w-md text-xs text-muted-foreground">
              {isPersonalScope
                ? "Assign GPS coordinates to your stops in the Stops directory to visualize your routes and stops on the map."
                : "Assign GPS coordinates to stops in the Stops directory or stream live CAN/GPS packets from buses to automatically build Region & Depot geofences and route overlays."}
            </p>
          </div>
        ) : (
          <>
            <GoogleMapView
              mapRef={mapRef}
              defaultCenter={fitPoints[0] ?? { lat: 17.44, lng: 78.38 }}
              defaultZoom={11.5}
              onMapReady={() => setMapReady(true)}
            >
              {/* Layer 1: Region Geofence Polygons / Circles */}
              {!isPersonalScope && showRegions &&
                regionGeofences.map((rf) => (
                  <div key={`reg-fence-${rf.region.id}`}>
                    {rf.shape.kind === "polygon" ? (
                      <MapPolygon
                        paths={rf.shape.vertices}
                        strokeColor={rf.color}
                        fillColor={rf.color}
                        fillOpacity={0.08}
                        strokeOpacity={0.75}
                        strokeWeight={2.5}
                        zIndex={1}
                        clickable
                        onClick={() =>
                          setSelectedEntity({
                            kind: "region",
                            regionId: rf.region.id,
                          })
                        }
                      />
                    ) : (
                      <MapCircle
                        center={rf.shape.center}
                        radiusMeters={rf.shape.radiusMeters}
                        strokeColor={rf.color}
                        fillOpacity={0.08}
                        strokeWeight={2.5}
                        zIndex={1}
                      />
                    )}
                    <MapMarker
                      position={rf.shape.centroid}
                      anchor="center"
                      zIndex={5}
                      clickable
                      onClick={() =>
                        setSelectedEntity({
                          kind: "region",
                          regionId: rf.region.id,
                        })
                      }
                    >
                      <div
                        className="flex items-center gap-1 rounded-full border bg-card/95 px-2.5 py-0.5 text-[10px] font-bold text-foreground shadow-elevated backdrop-blur-xs"
                        style={{ borderColor: rf.color }}
                      >
                        <Box className="size-3" style={{ color: rf.color }} />
                        <span>{rf.region.name}</span>
                      </div>
                    </MapMarker>
                  </div>
                ))}

              {/* Layer 2: Depot Geofence Polygons / Circles */}
              {!isPersonalScope && showDepots &&
                depotGeofences.map((df) => (
                  <div key={`dep-fence-${df.summary.depotId}`}>
                    {df.shape.kind === "polygon" ? (
                      <MapPolygon
                        paths={df.shape.vertices}
                        strokeColor={df.color}
                        fillColor={df.color}
                        fillOpacity={0.15}
                        strokeOpacity={0.9}
                        strokeWeight={2}
                        zIndex={2}
                        clickable
                        onClick={() =>
                          setSelectedEntity({
                            kind: "depot",
                            depotId: df.summary.depotId,
                          })
                        }
                      />
                    ) : (
                      <MapCircle
                        center={df.shape.center}
                        radiusMeters={df.shape.radiusMeters}
                        strokeColor={df.color}
                        fillOpacity={0.15}
                        strokeWeight={2}
                        zIndex={2}
                      />
                    )}
                    <MapMarker
                      position={df.shape.centroid}
                      anchor="bottom"
                      zIndex={8}
                      clickable
                      onClick={() =>
                        setSelectedEntity({
                          kind: "depot",
                          depotId: df.summary.depotId,
                        })
                      }
                    >
                      <div
                        className="flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold text-primary-foreground shadow-sm"
                        style={{
                          backgroundColor: df.color,
                          borderColor: df.color,
                        }}
                      >
                        <Warehouse className="size-3" />
                        <span className="max-w-[110px] truncate">
                          {df.summary.depotName}
                        </span>
                      </div>
                    </MapMarker>
                  </div>
                ))}

              {/* Layer 3: Filtered Route Corridors */}
              {showRoutes &&
                mappedRoutes.map((entry) => {
                  const isFocused =
                    selectedEntity?.kind === "route" &&
                    selectedEntity.routeId === entry.route.id;
                  const dimmed =
                    selectedEntity?.kind === "route" && !isFocused;
                  return (
                    <MapPolyline
                      key={`route-line-${entry.route.id}`}
                      positions={entry.positions}
                      color={isFocused ? mapColors.primary : entry.color}
                      weight={isFocused ? 5.5 : 3.5}
                      opacity={dimmed ? 0.25 : 0.85}
                      dashed={Boolean(entry.route.return)}
                      clickable
                      zIndex={isFocused ? 14 : 4}
                      onClick={() =>
                        setSelectedEntity({
                          kind: "route",
                          routeId: entry.route.id,
                        })
                      }
                    />
                  );
                })}

              {/* Layer 4: Stop Markers */}
              {showStops &&
                mappedStopPins.map((stopPin) => (
                  <MapDot
                    key={`stop-dot-${stopPin.id}`}
                    position={{ lat: stopPin.lat, lng: stopPin.lng }}
                    color={mapColors.info}
                    borderColor={mapColors.background}
                    size={7}
                    zIndex={6}
                  />
                ))}

              {/* Layer 5: Geo-Tagged Alert Pins */}
              {!isPersonalScope && showAlerts &&
                mappedAlertPins.map((alertPin) => (
                  <MapMarker
                    key={`alert-pin-${alertPin.id}`}
                    position={{ lat: alertPin.lat, lng: alertPin.lng }}
                    anchor="bottom"
                    zIndex={18}
                    clickable
                    onClick={() =>
                      navigate(
                        `/home/buses?busId=${alertPin.bus_id}&tab=reports`
                      )
                    }
                  >
                    <div
                      title={`${alertPin.registration}: ${alertPin.title}`}
                      className={cn(
                        "flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-elevated",
                        alertPin.severity === "critical"
                          ? "border-destructive bg-destructive text-destructive-foreground"
                          : "border-warning bg-warning text-warning-foreground"
                      )}
                    >
                      <AlertTriangle className="size-3" />
                      <span className="max-w-[100px] truncate">
                        {alertPin.title}
                      </span>
                    </div>
                  </MapMarker>
                ))}

              {/* Layer 6: Live Telemetry Buses */}
              {!isPersonalScope && showBuses &&
                mappedBusPins.map((busPin) => (
                  <MapMarker
                    key={`bus-pin-${busPin.busId}`}
                    position={{ lat: busPin.lat, lng: busPin.lng }}
                    anchor="center"
                    zIndex={
                      selectedEntity?.kind === "bus" &&
                      selectedEntity.busId === busPin.busId
                        ? 30
                        : 22
                    }
                    clickable
                    onClick={() =>
                      setSelectedEntity({ kind: "bus", busId: busPin.busId })
                    }
                  >
                    <BusMapMarker
                      label={busPin.registration}
                      bearing={busPin.headingDeg}
                      hasFault={busPin.hasFault}
                      activePulse={busPin.status === "moving"}
                      size="md"
                      ariaLabel={`Live bus ${busPin.registration}`}
                    />
                  </MapMarker>
                ))}
            </GoogleMapView>

            {/* Top-left Active Scope Pill */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex items-center gap-2 rounded-lg border border-border/80 bg-card/95 px-2.5 py-1 text-[11px] font-semibold text-foreground shadow-elevated backdrop-blur-xs">
              <span className="size-2 rounded-full bg-primary" />
              <span className="max-w-[260px] truncate">
                {activeScopeBreadcrumb}
              </span>
            </div>

            {/* Bottom-left Interactive Entity Inspector Card */}
            {selectedBus && (
              <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex w-[285px] flex-col gap-2.5 rounded-xl border border-border bg-card/95 p-3 shadow-elevated backdrop-blur-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-foreground">
                        {selectedBus.registration}
                      </span>
                      <Badge
                        variant={
                          selectedBus.status === "moving"
                            ? "success"
                            : selectedBus.status === "fault"
                              ? "destructive"
                              : selectedBus.status === "idle"
                                ? "info"
                                : "warning"
                        }
                        className="h-4 px-1.5 text-[10px] capitalize"
                      >
                        {selectedBus.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {selectedBus.speedKmh != null
                        ? `${selectedBus.speedKmh.toFixed(1)} km/h`
                        : "—"}
                      {selectedBus.fuelPct != null
                        ? ` · Fuel ${Math.round(selectedBus.fuelPct)}%`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEntity(null)}
                    aria-label="Close inspector"
                    className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    className="flex-1"
                    onClick={() =>
                      navigate(
                        `/home/buses?busId=${selectedBus.busId}&tab=powertrain`
                      )
                    }
                  >
                    <Gauge className="size-3" data-icon="inline-start" />
                    Powertrain
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="flex-1 border-border bg-card text-foreground"
                    onClick={() =>
                      navigate(
                        `/home/buses?busId=${selectedBus.busId}&tab=reports`
                      )
                    }
                  >
                    <BarChart3 className="size-3" data-icon="inline-start" />
                    Reports
                  </Button>
                </div>
              </div>
            )}

            {selectedRoute && (
              <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex w-[300px] flex-col gap-2 rounded-xl border border-border bg-card/95 p-3 text-xs shadow-elevated backdrop-blur-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="brand" className="font-mono">
                        {selectedRoute.route.route_number}
                      </Badge>
                      <Badge
                        variant={selectedRoute.route.return ? "warning" : "secondary"}
                        className="text-[10px]"
                      >
                        {selectedRoute.route.return ? "Return" : "Outbound"}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate font-semibold text-foreground">
                      {selectedRoute.route.source || "Origin"} →{" "}
                      {selectedRoute.route.destination || "Destination"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {selectedRoute.resolved.mappedCount}/
                      {selectedRoute.resolved.totalCount} stops mapped · ~
                      {selectedRoute.resolved.estimatedKm.toFixed(1)} km
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEntity(null)}
                    aria-label="Close route inspector"
                    className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    className="flex-1"
                    onClick={() =>
                      navigate(`/routes/create/${selectedRoute.route.id}`)
                    }
                  >
                    <Pencil className="size-3" data-icon="inline-start" />
                    Open Editor
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="flex-1 border-border bg-card text-foreground"
                    onClick={() =>
                      navigate(
                        isPersonalScope ? "/home/regular-routes" : "/home/routes"
                      )
                    }
                  >
                    All Routes
                  </Button>
                </div>
              </div>
            )}

            {selectedDepotFence && (
              <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex w-[290px] flex-col gap-2 rounded-xl border border-border bg-card/95 p-3 text-xs shadow-elevated backdrop-blur-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">
                      {selectedDepotFence.summary.depotName}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Region: {selectedDepotFence.summary.regionName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEntity(null)}
                    aria-label="Close depot inspector"
                    className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
                  <div className="rounded-md border border-border bg-surface-sunken/50 py-1">
                    <span className="block font-bold text-foreground">
                      {selectedDepotFence.summary.busCount}
                    </span>
                    <span className="text-[9px] text-muted-foreground uppercase">
                      Buses
                    </span>
                  </div>
                  <div className="rounded-md border border-border bg-surface-sunken/50 py-1">
                    <span className="block font-bold text-foreground">
                      {selectedDepotFence.summary.routeCount}
                    </span>
                    <span className="text-[9px] text-muted-foreground uppercase">
                      Routes
                    </span>
                  </div>
                  <div className="rounded-md border border-border bg-surface-sunken/50 py-1">
                    <span className="block font-bold text-foreground">
                      {selectedDepotFence.summary.mappedStopCount}/
                      {selectedDepotFence.summary.stopCount}
                    </span>
                    <span className="text-[9px] text-muted-foreground uppercase">
                      Stops
                    </span>
                  </div>
                </div>
                {!lockedDepotId && (
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      setRegionFilter(selectedDepotFence.summary.regionId);
                      setDepotFilter(selectedDepotFence.summary.depotId);
                      setSelectedEntity(null);
                    }}
                  >
                    Filter Map to This Depot
                  </Button>
                )}
              </div>
            )}

            {selectedRegionFence && (
              <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex w-[290px] flex-col gap-2 rounded-xl border border-border bg-card/95 p-3 text-xs shadow-elevated backdrop-blur-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">
                      {selectedRegionFence.region.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {selectedRegionFence.depotCount} depot(s) ·{" "}
                      {selectedRegionFence.routeCount} route(s) ·{" "}
                      {selectedRegionFence.busCount} bus(es)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEntity(null)}
                    aria-label="Close region inspector"
                    className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                {!lockedRegionId && !lockedDepotId && (
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      setRegionFilter(selectedRegionFence.region.id);
                      setDepotFilter("all");
                      setSelectedEntity(null);
                    }}
                  >
                    Filter Map to This Region
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </DetailSection>
  );
}
