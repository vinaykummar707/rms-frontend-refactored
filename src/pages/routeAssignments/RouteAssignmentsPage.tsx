import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { supabase } from "@/integrations/supabase/client";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { useAccess } from "@/core/access/useAccess";
import { FEATURES, PERMISSIONS } from "@/core/access/registry";
import { normalizeRoleSlug } from "@/config/constants/roles";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { routeCrud } from "@/features/routes/api/routeCrud";
import { useBuses } from "@/features/buses/hooks/useBuses";
import {
  exportRoutes,
  type RouteExportFormat,
} from "@/features/routes/services/routeService";
import { useRouteAssignments } from "@/features/routeAssignments";
import {
  WifiTransferDialog,
  WifiTransferStatusBadge,
  useWifiTransferStore,
} from "@/features/wifiTransfer";
import { isSaveCancelled } from "@/shared/utils/fileSystemExport";
import { sortByLatestCreated } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import type { IBusWithCameras } from "@/shared/types/bus";
import type { IDepot } from "@/shared/types/depot";
import type { IRegion } from "@/shared/types/region";
import type { IRoute } from "@/shared/types/route";
import type { BulkAssignmentMode } from "@/shared/types/routeAssignment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { EmptyState } from "@/components/common/StateFeedback";
import {
  MasterDetailLayout,
  MasterListItem,
  MasterListPagination,
  MasterListPanel,
  useMasterDetailState,
} from "@/components/master-detail";
import { BusAssignmentDetailView } from "./components/BusAssignmentDetailView";
import { BusAssignmentEditForm } from "./components/BusAssignmentEditForm";
import { BulkRouteAssignmentStudio } from "./components/BulkRouteAssignmentStudio";
import {
  AlertTriangle,
  Box,
  Building2,
  Bus,
  Plus,
  RefreshCw,
  Trash2,
  User as UserIcon,
  Warehouse,
  Waypoints,
  Wifi,
} from "lucide-react";

const LIST_PAGE_SIZE = 20;

interface RegularCustomerOption {
  id: string;
  user_id: string | null;
  email: string | null;
  customer_type: string | null;
  organization_id: string | null;
  role: { name: string } | null;
}

type CoverageFilter = "all" | "assigned" | "unassigned";

function getRouteShortLabel(route: IRoute): string {
  if (route.is_split_route && (route.route_number_1 || route.route_number_2)) {
    return `${route.route_number_1 || ""}/${route.route_number_2 || ""}`.trim();
  }
  return route.route_number || "Route";
}

export function RouteAssignmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkBusId = searchParams.get("busId");

  const {
    user,
    can,
    hasFeature,
    scopeOf,
    isSuperAdmin,
    isRegularCustomer,
    routeAccess,
  } = useAccess();

  const { selectedOrganization } = useOrganizationStore();
  const selectedRegion = useRegionStore((state) => state.selectedRegion);
  const setSelectedRegionInStore = useRegionStore((state) => state.setSelectedRegion);
  const { selectedDepot, setSelectedDepot } = useDepotStore();

  const viewScope = scopeOf(PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW);
  const isRegularUserScope = isRegularCustomer || viewScope === "own";
  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const isDepotAdmin = viewScope === "depot";

  const canManage = can(PERMISSIONS.ROUTE_ASSIGNMENTS_MANAGE);
  const canUsePAS = isSuperAdmin || hasFeature(FEATURES.PAS);
  const canWifiTransfer = can(PERMISSIONS.ROUTES_WIFI_TRANSFER);

  // Super Admin can toggle between STU Organization Fleet and Regular Customer Fleets
  const [masterScopeMode, setMasterScopeMode] = useState<"stu" | "regular">("stu");
  const [selectedRegularCustomerId, setSelectedRegularCustomerId] = useState<string>("");

  const isPersonalScope =
    isRegularUserScope || (isSuperAdmin && masterScopeMode === "regular");

  const activeOrgId = isPersonalScope
    ? null
    : selectedOrganization?.id || user?.organization_id || user?.organization?.id;

  const userRegionId = user?.region?.id || user?.region_id;
  const userDepotId = user?.depot?.id || user?.depot_id;

  // UI state
  const [searchTerm, setSearchTerm] = useState("");
  const [coverageFilter, setCoverageFilter] = useState<CoverageFilter>("all");
  const [checkedBusIds, setCheckedBusIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [pasManualStop, setPasManualStop] = useState<"0" | "1" | "2">("1");
  const [isMixedVersionDialogOpen, setIsMixedVersionDialogOpen] = useState(false);
  const [pendingExportWifiTarget, setPendingExportWifiTarget] = useState<string | null>(
    null
  );
  const [clearTargetBusIds, setClearTargetBusIds] = useState<string[] | null>(null);
  const [bulkInitialBusIds, setBulkInitialBusIds] = useState<string[]>([]);

  // ─── Super Admin: Regular Customer Selector ─────────────────────────────────
  const { data: regularCustomers = [] } = useQuery<RegularCustomerOption[]>({
    queryKey: ["route-assignments-regular-customers"],
    enabled: isSuperAdmin && masterScopeMode === "regular",
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("users")
        .select("id, user_id, email, customer_type, organization_id, role:roles(name)")
        .or("customer_type.eq.regular,organization_id.is.null")
        .order("email", { ascending: true });
      if (error) throw error;
      return ((data || []) as unknown as RegularCustomerOption[]).filter((u) => {
        const slug = normalizeRoleSlug(u.role?.name);
        return (
          slug !== "master" &&
          (u.customer_type === "regular" || slug === "user" || !u.organization_id)
        );
      });
    },
  });

  const activeRegularCustomer = useMemo(() => {
    if (!isSuperAdmin || masterScopeMode !== "regular") return null;
    return (
      regularCustomers.find((c) => c.id === selectedRegularCustomerId) ||
      regularCustomers[0] ||
      null
    );
  }, [isSuperAdmin, masterScopeMode, regularCustomers, selectedRegularCustomerId]);

  const regularCustomerItems = useMemo(
    () =>
      regularCustomers.map((c) => ({
        value: c.id,
        label: c.email || c.id,
      })),
    [regularCustomers]
  );

  const personalOwnerIds = useMemo(() => {
    if (isRegularUserScope) {
      return [user?.user_id, user?.id].filter((id): id is string => Boolean(id));
    }
    if (isSuperAdmin && masterScopeMode === "regular" && activeRegularCustomer) {
      return [activeRegularCustomer.user_id, activeRegularCustomer.id].filter(
        (id): id is string => Boolean(id)
      );
    }
    return [];
  }, [
    isRegularUserScope,
    user?.user_id,
    user?.id,
    isSuperAdmin,
    masterScopeMode,
    activeRegularCustomer,
  ]);

  // ─── STU Regions & Depots ───────────────────────────────────────────────────
  const {
    data: regionData,
    isLoading: isRegionsLoading,
    refetch: refetchRegions,
  } = regionCrud.useList({
    filters: { organization_id: activeOrgId || "" },
    orderBy: { column: "created_at", ascending: true },
    skip: isPersonalScope || !activeOrgId,
  });

  const {
    data: depotData,
    isLoading: isDepotsLoading,
    refetch: refetchDepots,
  } = depotCrud.useList({
    filters: { region_id: selectedRegion?.id || "" },
    orderBy: { column: "created_at", ascending: true },
    skip: isPersonalScope || !selectedRegion?.id,
  });

  const regions = useMemo(
    () => (regionData?.data as IRegion[]) || [],
    [regionData]
  );
  const depots = useMemo(
    () => (depotData?.data as IDepot[]) || [],
    [depotData]
  );

  const visibleRegions = useMemo(() => {
    if (isRegionOrDepotAdmin && userRegionId) {
      const filtered = regions.filter((r) => r.id === userRegionId);
      return filtered.length > 0 ? filtered : regions;
    }
    return regions;
  }, [regions, isRegionOrDepotAdmin, userRegionId]);

  const visibleDepots = useMemo(() => {
    if (isDepotAdmin && userDepotId) {
      const filtered = depots.filter((d) => d.id === userDepotId);
      return filtered.length > 0 ? filtered : depots;
    }
    return depots;
  }, [depots, isDepotAdmin, userDepotId]);

  const regionMap = useMemo(() => {
    const map = new Map<string, string>();
    regions.forEach((r) => map.set(r.id, r.name));
    return map;
  }, [regions]);

  const regionItems = useMemo(
    () => visibleRegions.map((r) => ({ label: r.name, value: r.id })),
    [visibleRegions]
  );

  const depotMap = useMemo(() => {
    const map = new Map<string, string>();
    depots.forEach((d) => map.set(d.id, d.name));
    return map;
  }, [depots]);

  const depotItems = useMemo(
    () => visibleDepots.map((d) => ({ label: d.name, value: d.id })),
    [visibleDepots]
  );

  // Sync Region selection
  useEffect(() => {
    if (isPersonalScope || !regionData) return;

    if (regions.length === 0) {
      if (selectedRegion) setSelectedRegionInStore(null);
      return;
    }

    if (isRegionOrDepotAdmin && userRegionId) {
      const assigned =
        regions.find((r) => r.id === userRegionId) || user?.region || null;
      if (assigned && selectedRegion?.id !== userRegionId) {
        setSelectedRegionInStore(assigned as IRegion);
        return;
      }
    }

    const isValid = regions.some((r) => r.id === selectedRegion?.id);
    if (!isValid && regions.length > 0) {
      setSelectedRegionInStore(regions[0] || null);
    }
  }, [
    isPersonalScope,
    regionData,
    regions,
    selectedRegion,
    setSelectedRegionInStore,
    isRegionOrDepotAdmin,
    userRegionId,
    user?.region,
  ]);

  // Sync Depot selection
  useEffect(() => {
    if (isPersonalScope || !depotData) return;

    if (depots.length === 0) {
      if (selectedDepot) setSelectedDepot(null);
      return;
    }

    if (isDepotAdmin && userDepotId) {
      const assigned =
        depots.find((d) => d.id === userDepotId) || user?.depot || null;
      if (assigned && selectedDepot?.id !== userDepotId) {
        setSelectedDepot(assigned as IDepot);
        return;
      }
    }

    const isValid = depots.some((d) => d.id === selectedDepot?.id);
    if (!isValid && depots.length > 0) {
      setSelectedDepot(depots[0] || null);
    }
  }, [
    isPersonalScope,
    depotData,
    depots,
    selectedDepot,
    setSelectedDepot,
    isDepotAdmin,
    userDepotId,
    user?.depot,
  ]);

  // ─── Scoped Buses & Routes Queries ──────────────────────────────────────────
  const {
    buses,
    isLoading: isBusesLoading,
    refetch: refetchBuses,
  } = useBuses(
    isPersonalScope ? null : selectedDepot?.id,
    isPersonalScope ? null : activeOrgId,
    {
      isRegular: isPersonalScope,
      createdByIds: personalOwnerIds,
      skip: isPersonalScope ? personalOwnerIds.length === 0 : !selectedDepot?.id || !activeOrgId,
    }
  );

  const {
    data: stuRoutesData,
    isLoading: isStuRoutesLoading,
    refetch: refetchStuRoutes,
  } = routeCrud.useList({
    filters: {
      depot_id: selectedDepot?.id || "",
      organization_id: activeOrgId || "",
    },
    orderBy: { column: "created_at", ascending: false },
    skip: isPersonalScope || !selectedDepot?.id || !activeOrgId,
  });

  const {
    data: personalRoutesData,
    isLoading: isPersonalRoutesLoading,
    refetch: refetchPersonalRoutes,
  } = useQuery<IRoute[]>({
    queryKey: ["route-assignments-personal-routes", personalOwnerIds.join(",")],
    enabled: isPersonalScope && personalOwnerIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("routes")
        .select("*")
        .is("depot_id", null)
        .in("created_by", personalOwnerIds)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as IRoute[];
    },
  });

  const scopedRoutes = useMemo(() => {
    const raw = isPersonalScope
      ? personalRoutesData || []
      : ((stuRoutesData?.data as IRoute[]) || []);
    const sorted = sortByLatestCreated(raw);
    if (routeAccess.isV1Only) {
      return sorted.filter((r) => r.version === "1.0");
    }
    if (routeAccess.isV2Only) {
      return sorted.filter((r) => r.version !== "1.0");
    }
    return sorted;
  }, [
    isPersonalScope,
    personalRoutesData,
    stuRoutesData,
    routeAccess.isV1Only,
    routeAccess.isV2Only,
  ]);

  const busIds = useMemo(() => buses.map((b) => b.id), [buses]);

  const {
    migrated,
    assignmentsByBusId,
    assignedRouteIdsByBusId,
    assignedBusIdsByRouteId,
    routesByBusId,
    isLoading: isAssignmentsLoading,
    refetch: refetchAssignments,
    bulkAssign,
    isBulkAssigning,
    replaceBusRoutes,
    isReplacingBusRoutes,
    removeRouteFromBus,
    isRemovingSingle,
    clearBusesRoutes,
    isClearingBuses,
  } = useRouteAssignments({
    busIds,
    routes: scopedRoutes,
    enabled: busIds.length > 0,
  });

  // ─── Filtering Buses for Master List ────────────────────────────────────────
  const assignedCountTotal = useMemo(
    () =>
      buses.filter((b) => (assignedRouteIdsByBusId.get(b.id)?.size ?? 0) > 0)
        .length,
    [buses, assignedRouteIdsByBusId]
  );

  const unassignedCountTotal = buses.length - assignedCountTotal;

  const filteredBuses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return buses.filter((bus) => {
      const assignedRoutes = routesByBusId.get(bus.id) || [];
      if (coverageFilter === "assigned" && assignedRoutes.length === 0) return false;
      if (coverageFilter === "unassigned" && assignedRoutes.length > 0) return false;
      if (!q) return true;

      if (bus.registration_number.toLowerCase().includes(q)) return true;
      if ((bus.wifi_ip || "").toLowerCase().includes(q)) return true;
      if ((bus.device_id || "").toLowerCase().includes(q)) return true;
      return assignedRoutes.some(
        (r) =>
          getRouteShortLabel(r).toLowerCase().includes(q) ||
          (r.source || "").toLowerCase().includes(q) ||
          (r.destination || "").toLowerCase().includes(q)
      );
    });
  }, [buses, routesByBusId, coverageFilter, searchTerm]);

  // Clear stale checked IDs when scope/list changes
  const validBusIdSet = useMemo(() => new Set(buses.map((b) => b.id)), [buses]);
  const activeCheckedBusIds = useMemo(
    () => checkedBusIds.filter((id) => validBusIdSet.has(id)),
    [checkedBusIds, validBusIdSet]
  );

  const getId = useCallback((b: IBusWithCameras) => b.id, []);
  const workspace = useMasterDetailState({
    items: filteredBuses,
    getId,
    initialSelectedId: deepLinkBusId,
  });

  // Sync deep-link ?busId=
  useEffect(() => {
    if (!deepLinkBusId || filteredBuses.length === 0) return;
    if (filteredBuses.some((b) => b.id === deepLinkBusId)) {
      workspace.selectItem(deepLinkBusId);
      setSearchParams({}, { replace: true });
    }
  }, [deepLinkBusId, filteredBuses, workspace, setSearchParams]);

  const selectedBus = workspace.selectedItem;
  const selectedBusRoutes = useMemo(
    () => (selectedBus ? routesByBusId.get(selectedBus.id) || [] : []),
    [selectedBus, routesByBusId]
  );
  const selectedBusAssignmentRows = useMemo(
    () => (selectedBus ? assignmentsByBusId.get(selectedBus.id) || [] : []),
    [selectedBus, assignmentsByBusId]
  );

  // ─── Handlers ───────────────────────────────────────────────────────────────
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        ...(!isPersonalScope && activeOrgId ? [refetchRegions(), refetchDepots()] : []),
        refetchBuses(),
        isPersonalScope ? refetchPersonalRoutes() : refetchStuRoutes(),
        refetchAssignments(),
      ]);
      notify.success("Route assignments refreshed");
    } catch {
      notify.error("Failed to refresh route assignments");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleOpenBulkAssign = (preselectedBusIds?: string[]) => {
    const initial =
      preselectedBusIds && preselectedBusIds.length > 0
        ? preselectedBusIds
        : activeCheckedBusIds.length > 0
          ? activeCheckedBusIds
          : selectedBus
            ? [selectedBus.id]
            : [];
    setBulkInitialBusIds(initial);
    workspace.startCreate();
  };

  const handleSaveSingleBus = async (routeIds: string[]) => {
    if (!selectedBus) return;
    try {
      await replaceBusRoutes({ busId: selectedBus.id, routeIds });
      workspace.completeSave(selectedBus.id);
    } catch {
      // Error toast is handled by useRouteAssignments mutation onError
    }
  };

  const handleApplyBulk = async (params: {
    busIds: string[];
    routeIds: string[];
    mode: BulkAssignmentMode;
  }) => {
    try {
      await bulkAssign(params);
      setCheckedBusIds([]);
      workspace.completeSave(params.busIds[0] || selectedBus?.id);
    } catch {
      // Error toast is handled by useRouteAssignments mutation onError
    }
  };

  const handleRemoveSingleRoute = async (route: IRoute) => {
    if (!selectedBus) return;
    try {
      await removeRouteFromBus({ busId: selectedBus.id, routeId: route.id });
    } catch {
      // Error toast is handled by useRouteAssignments mutation onError
    }
  };

  const handleConfirmClearBuses = async () => {
    if (!clearTargetBusIds || clearTargetBusIds.length === 0) return;
    try {
      await clearBusesRoutes(clearTargetBusIds);
      setCheckedBusIds((prev) =>
        prev.filter((id) => !clearTargetBusIds.includes(id))
      );
      setClearTargetBusIds(null);
    } catch {
      // Error toast is handled by useRouteAssignments mutation onError
    }
  };

  const executeBusRoutesExport = async (
    format: RouteExportFormat,
    openWifiTargetIp?: string | null
  ) => {
    if (!selectedBus || selectedBusRoutes.length === 0) {
      notify.warning("No assigned routes available to export for this bus");
      return;
    }

    const routesForFormat =
      format === "v1"
        ? selectedBusRoutes.filter((r) => r.version === "1.0")
        : selectedBusRoutes.filter((r) => r.version !== "1.0");

    const targetRoutes =
      routesForFormat.length > 0 ? routesForFormat : selectedBusRoutes;

    try {
      setIsExporting(true);
      notify.info(
        `Preparing ${format.toUpperCase()} package for ${selectedBus.registration_number}...`
      );
      const result = await exportRoutes(targetRoutes, format, {
        organizationId: activeOrgId || undefined,
        depotId: selectedDepot?.id || undefined,
        fileNamePrefix: selectedBus.registration_number.replace(/\s+/g, "_"),
        manualStop:
          format === "pas" ? (Number(pasManualStop) as 0 | 1 | 2) : undefined,
        pasEnabled: canUsePAS,
        // without the Wi-Fi dialog the ZIP has no other way out of the browser
        downloadToComputer: !canWifiTransfer,
      });

      const wifiStore = useWifiTransferStore.getState();
      const targetIp = openWifiTargetIp ?? selectedBus.wifi_ip;
      if (canWifiTransfer) {
        if (targetIp && targetIp.trim()) {
          wifiStore.setHardwareIp(targetIp.trim());
        }
        await wifiStore.loadPendingPackage();
        wifiStore.openDialog();
        notify.success(
          `Ready to transfer ${targetRoutes.length} route(s) to ${selectedBus.registration_number}`
        );
      } else {
        notify.success(
          `${format.toUpperCase()} package for ${selectedBus.registration_number} downloaded successfully (${targetRoutes.length} route(s))`
        );
      }

      // after a download the user wants one plain result, not a count without details
      if (canWifiTransfer && result.warningCount && result.warningCount > 0) {
        notify.warning(
          `PAS export completed with ${result.warningCount} warning(s).`
        );
      }
    } catch (error: unknown) {
      if (isSaveCancelled(error)) {
        notify.info("Export cancelled");
        return;
      }
      const msg =
        error instanceof Error
          ? error.message
          : `Export failed for ${format.toUpperCase()} format`;
      notify.error(msg);
    } finally {
      setIsExporting(false);
    }
  };

  const handleTriggerBusExport = (
    requestedFormat: "pis" | "pas",
    explicitWifiIp?: string | null
  ) => {
    if (!selectedBus || selectedBusRoutes.length === 0) {
      notify.warning("Assign at least one route to this bus before exporting");
      return;
    }

    const hasV1 = selectedBusRoutes.some((r) => r.version === "1.0");
    const hasV2 = selectedBusRoutes.some((r) => r.version !== "1.0");

    if (hasV1 && hasV2) {
      setPendingExportWifiTarget(explicitWifiIp ?? selectedBus.wifi_ip ?? null);
      setIsMixedVersionDialogOpen(true);
      return;
    }

    if (requestedFormat === "pas") {
      if (hasV1) {
        notify.warning("PAS package export only supports V2 routes.");
        return;
      }
      void executeBusRoutesExport("pas", explicitWifiIp);
      return;
    }

    void executeBusRoutesExport(hasV1 ? "v1" : "v2", explicitWifiIp);
  };

  const handleToggleBusCheckbox = (busId: string, checked: boolean) => {
    setCheckedBusIds((prev) =>
      checked
        ? Array.from(new Set([...prev, busId]))
        : prev.filter((id) => id !== busId)
    );
  };

  const allFilteredChecked =
    filteredBuses.length > 0 &&
    filteredBuses.every((b) => activeCheckedBusIds.includes(b.id));

  const handleToggleSelectAll = (checked: boolean) => {
    setCheckedBusIds(checked ? filteredBuses.map((b) => b.id) : []);
  };

  const totalPages = Math.max(1, Math.ceil(filteredBuses.length / LIST_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedBuses = useMemo(() => {
    const start = (safePage - 1) * LIST_PAGE_SIZE;
    return filteredBuses.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredBuses, safePage]);

  // ─── Empty / Prerequisite Guard States (STU Hierarchy) ──────────────────────
  if (!isPersonalScope && !activeOrgId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Building2 className="size-5 text-muted-foreground" />}
            title="No Organization Selected"
            description="Choose an active organization from the top switcher to manage bus route assignments."
          />
        </div>
      </div>
    );
  }

  if (!isPersonalScope && !isRegionsLoading && regions.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Box className="size-5 text-warning" />}
            title="No Regions Found"
            description="Configure a region, depot, buses, and routes first before assigning routes to buses."
            action={
              <Button
                variant="neutral"
                size="sm"
                render={<Link to="/home/regions" />}
                nativeButton={false}
              >
                Go to Regions
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (!isPersonalScope && !isDepotsLoading && depots.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Warehouse className="size-5 text-warning" />}
            title="No Depots in Region"
            description={`Create a depot under ${selectedRegion?.name ?? "this region"} to manage bus route assignments.`}
            action={
              <Button
                variant="neutral"
                size="sm"
                render={<Link to="/home/depots" />}
                nativeButton={false}
              >
                Go to Depots
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const scopeSubtitle = isPersonalScope
    ? isSuperAdmin && activeRegularCustomer?.email
      ? `Regular Customer · ${activeRegularCustomer.email}`
      : "Personal Fleet Scope"
    : `${selectedRegion?.name ?? "Region"} · ${selectedDepot?.name ?? "Depot"}`;

  const isLoadingList =
    isBusesLoading ||
    (isPersonalScope ? isPersonalRoutesLoading : isStuRoutesLoading) ||
    isAssignmentsLoading;

  const masterPanel = (
    <MasterListPanel
      title="Route Assignments"
      icon={<Waypoints />}
      count={filteredBuses.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search bus reg no, Wi-Fi IP, or route..."
      headerActions={
        <>
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label="Refresh route assignments"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && buses.length > 0 && (
            <Button
              size="sm"
              onClick={() => handleOpenBulkAssign()}
              disabled={!migrated}
            >
              <Plus data-icon="inline-start" />
              Bulk Assign
            </Button>
          )}
        </>
      }
      filters={
        <div className="flex flex-col gap-2">
          {isSuperAdmin && (
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={[masterScopeMode]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "stu" || next === "regular") {
                  setMasterScopeMode(next);
                  setCheckedBusIds([]);
                  workspace.setMode("view");
                }
              }}
              className="w-full"
              aria-label="Switch fleet customer tier"
            >
              <ToggleGroupItem value="stu" className="flex-1 text-xs">
                STU Fleet
              </ToggleGroupItem>
              <ToggleGroupItem value="regular" className="flex-1 text-xs">
                Regular Customers
              </ToggleGroupItem>
            </ToggleGroup>
          )}

          {isSuperAdmin && masterScopeMode === "regular" && (
            <Select
              value={activeRegularCustomer?.id ?? ""}
              onValueChange={(val) => {
                if (val) {
                  setSelectedRegularCustomerId(val);
                  setCheckedBusIds([]);
                  workspace.setMode("view");
                }
              }}
              items={regularCustomerItems}
            >
              <SelectTrigger aria-label="Select Regular Customer" className="w-full">
                <UserIcon className="size-3.5 text-muted-foreground" />
                <SelectValue placeholder="Choose regular customer..." />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {regularCustomers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id}>
                      {customer.email || customer.id}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}

          {!isPersonalScope && (regions.length > 0 || depots.length > 0) && (
            <div className="grid grid-cols-2 gap-2">
              {regions.length > 0 && (
                <Select
                  value={selectedRegion?.id ?? ""}
                  onValueChange={(val) => {
                    if (!val) return;
                    const match = regions.find((r) => r.id === val) || null;
                    setSelectedRegionInStore(match);
                    setCheckedBusIds([]);
                  }}
                  disabled={isRegionOrDepotAdmin || isRegionsLoading}
                  items={regionItems}
                >
                  <SelectTrigger aria-label="Select Region" className="w-full">
                    <SelectValue>
                      {(val) => (val ? regionMap.get(val) || "Region" : "Region")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {visibleRegions.map((region) => (
                        <SelectItem key={region.id} value={region.id}>
                          {region.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}

              {depots.length > 0 && (
                <Select
                  value={selectedDepot?.id ?? ""}
                  onValueChange={(val) => {
                    if (!val) return;
                    const match = depots.find((d) => d.id === val) || null;
                    setSelectedDepot(match);
                    setCheckedBusIds([]);
                  }}
                  disabled={isDepotAdmin || isDepotsLoading}
                  items={depotItems}
                >
                  <SelectTrigger aria-label="Select Depot" className="w-full">
                    <SelectValue>
                      {(val) => (val ? depotMap.get(val) || "Depot" : "Depot")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {visibleDepots.map((depot) => (
                        <SelectItem key={depot.id} value={depot.id}>
                          {depot.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          {buses.length > 0 && (
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={[coverageFilter]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "all" || next === "assigned" || next === "unassigned") {
                  setCoverageFilter(next);
                  setCurrentPage(1);
                }
              }}
              className="w-full"
              aria-label="Filter buses by route assignment status"
            >
              <ToggleGroupItem value="all" className="flex-1 tabular-nums text-xs">
                All ({buses.length})
              </ToggleGroupItem>
              <ToggleGroupItem value="assigned" className="flex-1 tabular-nums text-xs">
                Assigned ({assignedCountTotal})
              </ToggleGroupItem>
              <ToggleGroupItem value="unassigned" className="flex-1 tabular-nums text-xs">
                None ({unassignedCountTotal})
              </ToggleGroupItem>
            </ToggleGroup>
          )}
        </div>
      }
      bulkActions={
        filteredBuses.length > 0 || canWifiTransfer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
              <Checkbox
                checked={allFilteredChecked}
                onCheckedChange={(checked) => handleToggleSelectAll(Boolean(checked))}
                aria-label="Select all buses"
              />
              <span>
                {activeCheckedBusIds.length > 0
                  ? `${activeCheckedBusIds.length} selected`
                  : "Select all"}
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {canWifiTransfer && <WifiTransferStatusBadge />}
              {canManage && activeCheckedBusIds.length > 0 && (
                <>
                  <Button
                    size="xs"
                    onClick={() => handleOpenBulkAssign(activeCheckedBusIds)}
                    disabled={!migrated}
                  >
                    <Waypoints data-icon="inline-start" />
                    Assign ({activeCheckedBusIds.length})
                  </Button>
                  <Button
                    variant="destructive"
                    size="xs"
                    onClick={() => setClearTargetBusIds(activeCheckedBusIds)}
                    disabled={!migrated}
                  >
                    <Trash2 data-icon="inline-start" />
                    Clear
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : undefined
      }
      isLoading={isLoadingList}
      onListKeyDown={workspace.handleListKeyDown}
      isEmpty={filteredBuses.length === 0}
      emptyIcon={<Bus className="size-5 text-muted-foreground" />}
      emptyTitle={
        buses.length === 0
          ? "No Buses Registered in Scope"
          : "No Matching Buses"
      }
      emptyDescription={
        buses.length === 0
          ? "Register at least one bus in the Bus Registry before assigning routes."
          : "Try adjusting your search query or coverage filter."
      }
      emptyAction={
        buses.length === 0 ? (
          <Button
            variant="secondary"
            size="sm"
            render={<Link to="/home/buses" />}
            nativeButton={false}
          >
            Go to Bus Registry
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSearchTerm("");
              setCoverageFilter("all");
            }}
          >
            Reset Filters
          </Button>
        )
      }
      footer={
        filteredBuses.length > LIST_PAGE_SIZE ? (
          <MasterListPagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filteredBuses.length}
            pageSize={LIST_PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        ) : undefined
      }
    >
      {paginatedBuses.map((bus) => {
        const assignedRoutes = routesByBusId.get(bus.id) || [];
        const previewLabels = assignedRoutes.slice(0, 3).map(getRouteShortLabel);
        const remainingCount = Math.max(0, assignedRoutes.length - previewLabels.length);
        const isSelected = workspace.mode !== "create" && selectedBus?.id === bus.id;

        return (
          <MasterListItem
            key={bus.id}
            id={`assignment-bus-${bus.id}`}
            selected={isSelected}
            onSelect={() => workspace.selectItem(bus.id)}
            checked={activeCheckedBusIds.includes(bus.id)}
            onCheckedChange={(checked) => handleToggleBusCheckbox(bus.id, checked)}
            checkboxAriaLabel={`Select bus ${bus.registration_number}`}
            inactive={bus.active === false}
            leading={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                <Bus className="size-4" />
              </span>
            }
            title={bus.registration_number}
            subtitle={
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Wifi className="size-3 shrink-0" />
                <span>{bus.wifi_ip || "No Wi-Fi IP"}</span>
              </span>
            }
            trailing={
              <Badge
                variant={assignedRoutes.length > 0 ? "brand" : "outline"}
                className="tabular-nums"
              >
                {assignedRoutes.length}{" "}
                {assignedRoutes.length === 1 ? "route" : "routes"}
              </Badge>
            }
            meta={
              assignedRoutes.length > 0 ? (
                <>
                  {previewLabels.map((label, idx) => (
                    <Badge
                      key={`${bus.id}-${label}-${idx}`}
                      variant="secondary"
                      className="font-mono text-[11px]"
                    >
                      {label}
                    </Badge>
                  ))}
                  {remainingCount > 0 && (
                    <span className="text-[11px] font-medium text-muted-foreground">
                      +{remainingCount} more
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[11px] italic text-muted-foreground">
                  No routes assigned
                </span>
              )
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel =
    workspace.mode === "create" ? (
      <BulkRouteAssignmentStudio
        key={`bulk-${bulkInitialBusIds.join(",")}`}
        buses={buses}
        routes={scopedRoutes}
        initialBusIds={bulkInitialBusIds}
        assignedRouteIdsByBusId={assignedRouteIdsByBusId}
        assignedBusIdsByRouteId={assignedBusIdsByRouteId}
        isSubmitting={isBulkAssigning}
        onDirtyChange={workspace.setIsDirty}
        onCancel={workspace.cancelForm}
        onApply={handleApplyBulk}
      />
    ) : workspace.mode === "edit" && selectedBus ? (
      <BusAssignmentEditForm
        key={`edit-${selectedBus.id}`}
        bus={selectedBus}
        availableRoutes={scopedRoutes}
        initialRouteIds={selectedBusRoutes.map((r) => r.id)}
        allBuses={buses}
        assignedRouteIdsByBusId={assignedRouteIdsByBusId}
        assignedBusIdsByRouteId={assignedBusIdsByRouteId}
        isSaving={isReplacingBusRoutes}
        onDirtyChange={workspace.setIsDirty}
        onCancel={workspace.cancelForm}
        onSave={handleSaveSingleBus}
      />
    ) : (
      <BusAssignmentDetailView
        bus={selectedBus}
        assignedRoutes={selectedBusRoutes}
        assignmentRows={selectedBusAssignmentRows}
        scopeSubtitle={scopeSubtitle}
        routeLinkBasePath={isPersonalScope ? "/home/regular-routes" : "/home/routes"}
        migrated={migrated}
        canManage={canManage}
        canUsePAS={canUsePAS}
        canWifiTransfer={canWifiTransfer}
        isExporting={isExporting}
        isRemovingSingle={isRemovingSingle}
        pasManualStop={pasManualStop}
        onPasManualStopChange={setPasManualStop}
        onEdit={workspace.startEdit}
        onOpenBulkAssign={() => handleOpenBulkAssign()}
        onExport={(format) => handleTriggerBusExport(format)}
        onPushWifi={() =>
          handleTriggerBusExport("pis", selectedBus?.wifi_ip ?? null)
        }
        onRemoveRoute={handleRemoveSingleRoute}
        onClearAll={() => {
          if (selectedBus) setClearTargetBusIds([selectedBus.id]);
        }}
      />
    );

  const mixedV1Count = selectedBusRoutes.filter((r) => r.version === "1.0").length;
  const mixedV2Count = selectedBusRoutes.filter((r) => r.version !== "1.0").length;

  return (
    <>
      <MasterDetailLayout
        master={masterPanel}
        detail={detailPanel}
        unsavedDialogOpen={workspace.showUnsavedDialog}
        onConfirmDiscard={workspace.confirmDiscard}
        onDismissUnsaved={workspace.dismissUnsavedDialog}
      />

      <Dialog
        open={isMixedVersionDialogOpen}
        onOpenChange={setIsMixedVersionDialogOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-warning-subtle-foreground">
                <AlertTriangle className="size-5" />
              </div>
              <div>
                <DialogTitle>Mixed Route Versions Assigned</DialogTitle>
                <DialogDescription>
                  Choose which route bundle version to export for{" "}
                  {selectedBus?.registration_number || "this bus"}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <Alert variant="warning">
            <AlertTriangle />
            <AlertTitle>
              {mixedV1Count} V1 and {mixedV2Count} V2 route(s) assigned
            </AlertTitle>
            <AlertDescription>
              Hardware export packages only support V1 or V2 routes at one time.
              Choose which format bundle to prepare now.
            </AlertDescription>
          </Alert>

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              variant="neutral"
              onClick={() => setIsMixedVersionDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setIsMixedVersionDialogOpen(false);
                void executeBusRoutesExport("v1", pendingExportWifiTarget);
              }}
            >
              Export V1 ({mixedV1Count})
            </Button>
            <Button
              onClick={() => {
                setIsMixedVersionDialogOpen(false);
                void executeBusRoutesExport("v2", pendingExportWifiTarget);
              }}
            >
              Export V2 ({mixedV2Count})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmAlertDialog
        open={Boolean(clearTargetBusIds && clearTargetBusIds.length > 0)}
        onOpenChange={(open) => {
          if (!open) setClearTargetBusIds(null);
        }}
        title={
          clearTargetBusIds && clearTargetBusIds.length > 1
            ? `Unassign All Routes from ${clearTargetBusIds.length} Buses?`
            : "Unassign All Routes from This Bus?"
        }
        description="This removes the bus-to-route assignment links only. The underlying routes and buses will remain intact."
        confirmLabel="Unassign All"
        tone="destructive"
        loading={isClearingBuses}
        onConfirm={handleConfirmClearBuses}
      />

      {canWifiTransfer && <WifiTransferDialog />}
    </>
  );
}

export default RouteAssignmentsPage;
