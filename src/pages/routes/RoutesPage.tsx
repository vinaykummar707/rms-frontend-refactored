import { useState, useMemo, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { cn } from "cn";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS, FEATURES } from "@/core/access/registry";
import { supabase } from "@/integrations/supabase/client";
import { useFontFileByLanguage } from "@/shared/utils/getFontFileByLanguage";
import {
  buildV2RoutesBatchPayloads,
  validateV2RouteImportRows,
} from "@/shared/utils/excelImport";
import { ExcelImportDialog } from "@/components/common/ExcelImportDialog";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { routeCrud } from "@/features/routes/api/routeCrud";
import { stopCrud } from "@/features/stops/api/stopCrud";
import {
  createReturnRoute,
  duplicateRoute,
  exportRoutes,
  type RouteExportFormat,
} from "@/features/routes/services/routeService";
import { sortByLatestCreated } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import type { IRoute } from "@/shared/types/route";
import type { IStop } from "@/shared/types/stop";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { EmptyState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import {
  MasterDetailLayout,
  MasterListItem,
  MasterListPagination,
  MasterListPanel,
  useMasterDetailState,
} from "@/components/master-detail";
import { RouteDetailWorkspace } from "./components/RouteDetailWorkspace";
import { RouteExportButton } from "./components/RouteExportButton";
import { MixedVersionExportDialog } from "./components/MixedVersionExportDialog";
import {
  WifiTransferStatusBadge,
  WifiTransferDialog,
  useWifiTransferStore,
} from "@/features/wifiTransfer";
import { isSaveCancelled } from "@/shared/utils/fileSystemExport";
import {
  Route as RouteIcon,
  Plus,
  RefreshCw,
  Trash2,
  Warehouse,
  Building2,
  Box,
  FileSpreadsheet,
} from "lucide-react";

const LIST_PAGE_SIZE = 20;

export function RoutesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Stores and Auth Context
  const { selectedOrganization } = useOrganizationStore();
  const selectedRegion = useRegionStore(
    (state) => state.routesPageRegion ?? state.selectedRegion
  );
  const setRoutesPageRegion = useRegionStore((state) => state.setRoutesPageRegion);

  const selectedDepot = useDepotStore(
    (state) => state.routesPageDepot ?? state.selectedDepot
  );
  const setRoutesPageDepot = useDepotStore((state) => state.setRoutesPageDepot);

  const {
    user,
    routeAccess,
    isRegularCustomer: isRegular,
    isSuperAdmin: isSuper,
    can,
    hasFeature,
    scopeOf,
  } = useAccess();
  const getFontFileByLanguage = useFontFileByLanguage();

  const activeOrgId =
    selectedOrganization?.id || user?.organization_id || user?.organization?.id;

  const viewScope = scopeOf(PERMISSIONS.ROUTES_VIEW);
  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const isDepotAdmin = viewScope === "depot";
  const canManage = can(PERMISSIONS.ROUTES_MANAGE);
  const canV1 = can(PERMISSIONS.ROUTES_V1);
  const canV2 = can(PERMISSIONS.ROUTES_V2);
  const canWifiTransfer = can(PERMISSIONS.ROUTES_WIFI_TRANSFER);
  const canExcelImportV2 =
    canManage && canV2 && hasFeature(FEATURES.EXCEL_IMPORT);
  const canUsePAS = isSuper || hasFeature(FEATURES.PAS);

  // URL Deep Linking params
  const highlightRouteId =
    searchParams.get("highlightRouteId") || searchParams.get("routeId");

  // Local Component States
  const [searchTerm, setSearchTerm] = useState("");
  const [versionFilter, setVersionFilter] = useState<"all" | "v1" | "v2">("all");
  const [selectedRouteIds, setSelectedRouteIds] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [pasManualStop, setPasManualStop] = useState<"0" | "1" | "2">("1");
  const [currentPage, setCurrentPage] = useState(1);

  // Dialog States (Destructive / Export Conflict / Excel Import only)
  const [deletingRoute, setDeletingRoute] = useState<IRoute | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isMixedVersionDialogOpen, setIsMixedVersionDialogOpen] = useState(false);
  const [isImportV2Open, setIsImportV2Open] = useState(false);

  // Auto-open route creator for regular customer if routed with ?create=true
  useEffect(() => {
    if (isRegular && searchParams.get("create") === "true") {
      setSearchParams({}, { replace: true });
      if (routeAccess.isV1Only) {
        navigate("/routes/create-v1");
      } else {
        navigate("/routes/create");
      }
    }
  }, [isRegular, searchParams, routeAccess, navigate, setSearchParams]);

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  // Fetch Regions for this organization
  const { data: regionData, isLoading: isRegionsLoading, refetch: refetchRegions } =
    regionCrud.useList({
      filters: {
        organization_id: activeOrgId || "",
      },
      orderBy: { column: "created_at", ascending: true },
      skip: !activeOrgId,
    });

  // Fetch Depots for selected region
  const { data: depotData, isLoading: isDepotsLoading, refetch: refetchDepots } =
    depotCrud.useList({
      filters: {
        region_id: selectedRegion?.id || "",
      },
      orderBy: { column: "created_at", ascending: true },
      skip: !selectedRegion?.id,
    });

  // Fetch Routes for selected depot and active organization
  const {
    data: routesData,
    isLoading: isRoutesLoading,
    refetch: refetchRoutes,
  } = routeCrud.useList({
    filters: {
      depot_id: selectedDepot?.id || "",
      organization_id: activeOrgId || "",
    },
    orderBy: { column: "created_at", ascending: false },
    custom(query) {
      return query.select(`*, created_by_user:created_by (email)`);
    },
    skip: !selectedDepot?.id || !activeOrgId,
  });

  // Mutations
  const { mutateAsync: deleteRouteMutation, isPending: isDeletingSingle } =
    routeCrud.useDelete();
  const { mutateAsync: deleteSelectedRoutesMutation, isPending: isDeletingBulk } =
    routeCrud.useDeleteAll();

  const regions = useMemo(
    () => (regionData?.data as IRegion[]) || [],
    [regionData]
  );
  const depots = useMemo(
    () => (depotData?.data as IDepot[]) || [],
    [depotData]
  );
  const rawRoutes = useMemo(() => {
    const list = (routesData?.data as IRoute[]) || [];
    return sortByLatestCreated(list);
  }, [routesData]);

  // Depot Stops Catalog for embedded Route Map Preview (when PAS is enabled)
  const { data: depotStopsData } = stopCrud.useList({
    filters: { depot_id: selectedDepot?.id || "" },
    skip: !selectedDepot?.id || !canUsePAS,
  });
  const depotStops = useMemo(
    () => ((depotStopsData?.data as IStop[]) || []),
    [depotStopsData]
  );

  const userRegionId = user?.region?.id || (user as any)?.region_id;
  const userDepotId = user?.depot?.id || (user as any)?.depot_id;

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

  // Select Item Maps for Shadcn Select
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

  // ─── Auto-Selection Synchronizers ──────────────────────────────────────────

  // Auto-select or validate Region
  useEffect(() => {
    if (!regionData) return;

    if (regions.length === 0) {
      if (selectedRegion) {
        setRoutesPageRegion(null);
      }
      return;
    }

    const userRegionId = user?.region?.id || (user as any)?.region_id;

    // Auto-select user's assigned region ONLY for region_admin or depot_admin
    if (isRegionOrDepotAdmin && userRegionId) {
      const assigned =
        regions.find((r) => r.id === userRegionId) || user?.region || null;
      if (assigned && selectedRegion?.id !== userRegionId) {
        setRoutesPageRegion(assigned as any);
        return;
      }
    }

    const isSelectedRegionValid = regions.some(
      (region) => region.id === selectedRegion?.id
    );

    // If master, org admin, or selection is invalid, select the first from list
    if (!isSelectedRegionValid && regions.length > 0) {
      setRoutesPageRegion(regions[0] || null);
    }
  }, [regions, regionData, selectedRegion, setRoutesPageRegion, isRegionOrDepotAdmin, user]);

  // Auto-select or validate Depot
  useEffect(() => {
    if (!depotData) return;

    if (depots.length === 0) {
      if (selectedDepot) {
        setRoutesPageDepot(null);
      }
      return;
    }

    const userDepotId = user?.depot?.id || (user as any)?.depot_id;

    // Auto-select user's assigned depot ONLY for depot_admin
    if (isDepotAdmin && userDepotId) {
      const assigned =
        depots.find((d) => d.id === userDepotId) || user?.depot || null;
      if (assigned && selectedDepot?.id !== userDepotId) {
        setRoutesPageDepot(assigned as any);
        return;
      }
    }

    const isSelectedDepotValid = depots.some(
      (depot) => depot.id === selectedDepot?.id
    );

    if (!isSelectedDepotValid && depots.length > 0) {
      setRoutesPageDepot(depots[0] || null);
    }
  }, [depots, depotData, selectedDepot, setRoutesPageDepot, isDepotAdmin, user]);

  // ─── Filtering Logic ────────────────────────────────────────────────────────

  const versionFilteredRoutes = useMemo(() => {
    if (!rawRoutes) return [];
    if (routeAccess.isV1Only) {
      return rawRoutes.filter((r) => r.version === "1.0");
    }
    if (routeAccess.isV2Only) {
      return rawRoutes.filter((r) => r.version !== "1.0");
    }
    if (versionFilter === "v1") {
      return rawRoutes.filter((r) => r.version === "1.0");
    }
    if (versionFilter === "v2") {
      return rawRoutes.filter((r) => r.version !== "1.0");
    }
    return rawRoutes;
  }, [rawRoutes, routeAccess.isV1Only, routeAccess.isV2Only, versionFilter]);

  const filteredRoutes = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();
    if (!search) return versionFilteredRoutes;

    return versionFilteredRoutes.filter((route) => {
      const routeNo = (route.route_number || "").toLowerCase();
      const split1 = (route.route_number_1 || "").toLowerCase();
      const split2 = (route.route_number_2 || "").toLowerCase();
      const source = (route.source || "").toLowerCase();
      const dest = (route.destination || "").toLowerCase();
      const via = (route.via || "").toLowerCase();
      const email = (route.created_by_user?.email || "").toLowerCase();

      return (
        routeNo.includes(search) ||
        split1.includes(search) ||
        split2.includes(search) ||
        source.includes(search) ||
        dest.includes(search) ||
        via.includes(search) ||
        email.includes(search)
      );
    });
  }, [versionFilteredRoutes, searchTerm]);

  // Selected routes objects lookup
  const selectedRouteIdsSet = useMemo(
    () => new Set(selectedRouteIds),
    [selectedRouteIds]
  );

  const selectedRouteObjects = useMemo(() => {
    if (selectedRouteIds.length === 0) return [];
    return rawRoutes.filter((route) => selectedRouteIdsSet.has(route.id));
  }, [rawRoutes, selectedRouteIdsSet]);

  // ─── Highlight Route Sync ───────────────────────────────────────────────────

  useEffect(() => {
    if (!highlightRouteId || rawRoutes.length === 0) return;
    const target = rawRoutes.find((r) => r.id === highlightRouteId);
    if (target) {
      setSelectedRouteIds((prev) =>
        prev.includes(highlightRouteId) ? prev : [highlightRouteId, ...prev]
      );

      if (target.version === "1.0" && versionFilter === "v2") {
        setVersionFilter("all");
      } else if (target.version !== "1.0" && versionFilter === "v1") {
        setVersionFilter("all");
      }

      const timer = setTimeout(() => {
        const rowElement = document.getElementById(
          `route-row-${highlightRouteId}`
        );
        if (rowElement) {
          rowElement.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 300);

      return () => clearTimeout(timer);
    }
  }, [highlightRouteId, rawRoutes, versionFilter]);

  // ─── Event Handlers ─────────────────────────────────────────────────────────

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([refetchRoutes(), refetchDepots(), refetchRegions()]);
      notify.success("Routes refreshed successfully");
    } catch {
      notify.error("Failed to refresh routes");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleRegionChange = (val: string | null) => {
    if (!val) return;
    const nextRegion = regions.find((r) => r.id === val) || null;
    setRoutesPageRegion(nextRegion);
  };

  const handleDepotChange = (val: string | null) => {
    if (!val) return;
    const nextDepot = depots.find((d) => d.id === val) || null;
    setRoutesPageDepot(nextDepot);
  };

  const handleAddV1Route = () => {
    if (!activeOrgId || !selectedDepot?.id) return;
    navigate(`/routes/create-v1/${activeOrgId}/${selectedDepot.id}`);
  };

  const handleAddV2Route = () => {
    if (!activeOrgId || !selectedDepot?.id) return;
    navigate(`/routes/create/${activeOrgId}/${selectedDepot.id}`);
  };

  const handleEditRoute = (routeId: string) => {
    const route = rawRoutes.find((r) => r.id === routeId);
    if (!route) return;

    const isV1 = route.version === "1.0";

    if (isV1) {
      if (!canV1) {
        notify.error("You do not have permission to edit V1 routes");
        return;
      }
      navigate(`/routes/create-v1/${activeOrgId}/${selectedDepot?.id}/${routeId}`);
    } else {
      if (!canV2) {
        notify.error("You do not have permission to edit V2 routes");
        return;
      }
      navigate(`/routes/create/${activeOrgId}/${selectedDepot?.id}/${routeId}`);
    }
  };

  const handleDuplicateRoute = async (routeId: string, suffix: string = "D") => {
    try {
      const duplicated = await duplicateRoute(routeId, suffix, user?.id);
      notify.success(`Route duplicated as "${duplicated.route_number}"`);
      refetchRoutes();
    } catch (error: any) {
      if (error?.code === "23505" || error?.message?.includes("23505")) {
        notify.error("A route with this number already exists in this depot.");
      } else {
        notify.error(error?.message || "Failed to duplicate route");
      }
    }
  };

  const handleReturnRoute = async (
    routeId: string,
    suffix: string = "(Return)"
  ) => {
    try {
      await createReturnRoute(routeId, suffix, user?.id, {
        getFontFamily: getFontFileByLanguage,
        onBitmapWarning: (failedCount) =>
          notify.warning(
            `${failedCount} return-route bitmap(s) could not be regenerated. Open the route to regenerate them.`
          ),
      });
      notify.success("Return route created successfully");
      refetchRoutes();
    } catch (error: any) {
      notify.error(error?.message || "Failed to create return route");
    }
  };

  // Single Route Delete
  const handlePromptDeleteRoute = (route: IRoute) => {
    setDeletingRoute(route);
  };

  const handleConfirmDeleteRoute = async () => {
    if (!deletingRoute) return;
    try {
      await deleteRouteMutation(deletingRoute.id);
      notify.success(`Route "${deletingRoute.route_number}" deleted successfully`);
      setSelectedRouteIds((prev) => prev.filter((id) => id !== deletingRoute.id));
      setDeletingRoute(null);
      refetchRoutes();
    } catch (error: any) {
      notify.error(error?.message || "Failed to delete route");
    }
  };

  // Multi-route Selection Handlers
  const handleSelectedChange = (routeId: string, selected: boolean) => {
    setSelectedRouteIds((prev) =>
      selected ? [...prev, routeId] : prev.filter((id) => id !== routeId)
    );
  };

  const handleSelectAllChange = (checked: boolean, pageRouteIds?: string[]) => {
    if (pageRouteIds && pageRouteIds.length > 0) {
      if (checked) {
        setSelectedRouteIds((prev) => Array.from(new Set([...prev, ...pageRouteIds])));
      } else {
        const pageSet = new Set(pageRouteIds);
        setSelectedRouteIds((prev) => prev.filter((id) => !pageSet.has(id)));
      }
    } else {
      if (checked && filteredRoutes.length > 0) {
        setSelectedRouteIds(filteredRoutes.map((r) => r.id));
      } else {
        setSelectedRouteIds([]);
      }
    }
  };

  // Bulk Delete
  const handleConfirmBulkDelete = async () => {
    if (selectedRouteIds.length === 0) return;
    try {
      await deleteSelectedRoutesMutation(selectedRouteIds);
      notify.success(
        `${selectedRouteIds.length} route(s) deleted successfully`
      );
      setSelectedRouteIds([]);
      setIsBulkDeleteOpen(false);
      refetchRoutes();
    } catch (error: any) {
      notify.error(error?.message || "Failed to delete selected routes");
    }
  };

  // Export Selected Routes
  const handleExportSelectedRoutes = (requestedFormat?: "pis" | "pas") => {
    if (selectedRouteObjects.length === 0) {
      notify.warning("No routes selected for export");
      return;
    }

    const hasV1Routes = selectedRouteObjects.some((r) => r.version === "1.0");
    const hasV2Routes = selectedRouteObjects.some((r) => r.version !== "1.0");

    if (hasV1Routes && hasV2Routes) {
      setIsMixedVersionDialogOpen(true);
      return;
    }

    if (requestedFormat === "pas") {
      if (hasV1Routes) {
        notify.warning("PAS package export only supports V2 routes.");
        return;
      }
      executeExport("pas");
      return;
    }

    executeExport(hasV1Routes ? "v1" : "v2");
  };

  const executeExport = async (format: RouteExportFormat) => {
    if (selectedRouteObjects.length === 0) {
      notify.warning("No routes selected for export");
      return;
    }

    try {
      setIsExporting(true);
      notify.info(`Requesting ${format.toUpperCase()} export package...`);
      const result = await exportRoutes(selectedRouteObjects, format, {
        organizationId: activeOrgId,
        depotId: selectedDepot?.id,
        manualStop:
          format === "pas"
            ? (Number(pasManualStop) as 0 | 1 | 2)
            : undefined,
        pasEnabled: canUsePAS,
        // without the Wi-Fi dialog the ZIP has no other way out of the browser
        downloadToComputer: !canWifiTransfer,
      });
      if (canWifiTransfer) {
        await useWifiTransferStore.getState().loadPendingPackage();
        useWifiTransferStore.getState().openDialog();
        notify.success(
          `Package prepared for Signboard Wi-Fi Transfer (${selectedRouteObjects.length} route(s))`
        );
      } else {
        notify.success(
          `${format.toUpperCase()} package downloaded successfully (${selectedRouteObjects.length} route(s))`
        );
      }
      // after a download the user wants one plain result, not a count without details
      if (canWifiTransfer && result.warningCount && result.warningCount > 0) {
        notify.warning(
          `PAS export completed with ${result.warningCount} warning(s).`
        );
      }
    } catch (error: any) {
      if (isSaveCancelled(error)) {
        notify.info("Export cancelled");
        return;
      }
      notify.error(error?.message || `Export failed for ${format.toUpperCase()} format`);
    } finally {
      setIsExporting(false);
    }
  };

  // ─── Status & Counts ────────────────────────────────────────────────────────

  const v1Count = useMemo(
    () => rawRoutes.filter((r) => r.version === "1.0").length,
    [rawRoutes]
  );
  const v2Count = useMemo(
    () => rawRoutes.filter((r) => r.version !== "1.0").length,
    [rawRoutes]
  );

  const hasRegions = regions.length > 0;
  const hasDepots = depots.length > 0;

  const getId = useCallback((r: IRoute) => r.id, []);
  const workspace = useMasterDetailState({
    items: filteredRoutes,
    getId,
    initialSelectedId: highlightRouteId,
  });

  useEffect(() => {
    if (highlightRouteId && rawRoutes.some((r) => r.id === highlightRouteId)) {
      workspace.setSelectedId(highlightRouteId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightRouteId, rawRoutes.length]);

  const totalPages = Math.max(1, Math.ceil(filteredRoutes.length / LIST_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedRoutes = useMemo(() => {
    const start = (safePage - 1) * LIST_PAGE_SIZE;
    return filteredRoutes.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredRoutes, safePage]);

  const allSelected =
    filteredRoutes.length > 0 &&
    filteredRoutes.every((r) => selectedRouteIdsSet.has(r.id));

  if (!activeOrgId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Building2 className="size-5 text-muted-foreground" />}
            title="No Organization Selected"
            description="Please choose an active organization from the top bar selector to manage its transit routes."
          />
        </div>
      </div>
    );
  }

  if (regions.length === 0 && !isRegionsLoading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Box className="size-5 text-warning" />}
            title="No Administrative Regions Found"
            description="Routes belong to operational depots inside administrative regions. Please configure at least one region first."
            action={
              <Button render={<Link to="/home/regions" />} nativeButton={false} size="sm">
                <Plus data-icon="inline-start" />
                Configure Regions First
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (depots.length === 0 && !isDepotsLoading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Warehouse className="size-5 text-warning" />}
            title="No Depots Found"
            description={`No operational depots have been created for ${
              selectedRegion?.name || "this region"
            }. Routes must belong to a depot facility.`}
            action={
              <Button render={<Link to="/home/depots" />} nativeButton={false} size="sm">
                <Plus data-icon="inline-start" />
                Configure Depots First
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const masterPanel = (
    <MasterListPanel
      title="Routes"
      icon={<RouteIcon />}
      count={filteredRoutes.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search route no, source, destination..."
      filters={
        <div className="flex flex-col gap-2">
          {(hasRegions || hasDepots) && (
            <div className="grid grid-cols-2 gap-2">
              {hasRegions && (
                <Select
                  value={selectedRegion?.id ?? ""}
                  onValueChange={handleRegionChange}
                  items={regionItems}
                  disabled={isRegionOrDepotAdmin}
                >
                  <SelectTrigger aria-label="Select Region" className="w-full">
                    <SelectValue placeholder="Region">
                      {(val: string | null) =>
                        val ? regionMap.get(val) || val : null
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {visibleRegions.map((reg) => (
                        <SelectItem key={reg.id} value={reg.id}>
                          {reg.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}

              {hasDepots && (
                <Select
                  value={selectedDepot?.id ?? ""}
                  onValueChange={handleDepotChange}
                  items={depotItems}
                  disabled={isDepotAdmin}
                >
                  <SelectTrigger aria-label="Select Depot" className="w-full">
                    <SelectValue placeholder="Depot">
                      {(val: string | null) =>
                        val ? depotMap.get(val) || val : null
                      }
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

          {(routeAccess.isDualUser || isSuper) && rawRoutes.length > 0 && (
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={[versionFilter]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "all" || next === "v1" || next === "v2") {
                  setVersionFilter(next);
                }
              }}
              className="w-full"
              aria-label="Filter routes by version"
            >
              <ToggleGroupItem value="all" className="flex-1 tabular-nums text-xs">
                All ({rawRoutes.length})
              </ToggleGroupItem>
              <ToggleGroupItem value="v1" className="flex-1 tabular-nums text-xs">
                V1 ({v1Count})
              </ToggleGroupItem>
              <ToggleGroupItem value="v2" className="flex-1 tabular-nums text-xs">
                V2 ({v2Count})
              </ToggleGroupItem>
            </ToggleGroup>
          )}
        </div>
      }
      bulkActions={
        filteredRoutes.length > 0 || canWifiTransfer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(checked) =>
                  handleSelectAllChange(Boolean(checked))
                }
                aria-label="Select all routes"
              />
              <span>
                {selectedRouteIds.length > 0
                  ? `${selectedRouteIds.length} selected`
                  : "Select all"}
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {canWifiTransfer && <WifiTransferStatusBadge />}
              {selectedRouteIds.length > 0 && (
                <>
                  <RouteExportButton
                    selectedCount={selectedRouteIds.length}
                    isExporting={isExporting}
                    canUsePAS={canUsePAS}
                    pasManualStop={pasManualStop}
                    onPasManualStopChange={setPasManualStop}
                    onExport={handleExportSelectedRoutes}
                  />
                  {canManage && (
                    <Button
                      variant="destructive"
                      size="xs"
                      onClick={() => setIsBulkDeleteOpen(true)}
                    >
                      <Trash2 data-icon="inline-start" />
                      Delete ({selectedRouteIds.length})
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        ) : undefined
      }
      headerActions={
        <>
          {canExcelImportV2 && (
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => setIsImportV2Open(true)}
              disabled={!selectedDepot}
              aria-label="Import V2 Routes from Excel"
              title="Import Excel"
            >
              <FileSpreadsheet />
            </Button>
          )}
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label="Refresh routes"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && canV1 && (
            <Button
              variant={canV2 ? "secondary" : "primary"}
              size="sm"
              onClick={handleAddV1Route}
              disabled={!selectedDepot}
            >
              <Plus data-icon="inline-start" />
              {canV2 ? "V1" : "Add"}
            </Button>
          )}
          {canManage && canV2 && (
            <Button
              size="sm"
              onClick={handleAddV2Route}
              disabled={!selectedDepot}
            >
              <Plus data-icon="inline-start" />
              {canV1 ? "V2" : "Add"}
            </Button>
          )}
        </>
      }
      isLoading={isRoutesLoading || isRegionsLoading || isDepotsLoading}
      isEmpty={filteredRoutes.length === 0}
      emptyIcon={<RouteIcon className="size-5 text-muted-foreground" />}
      emptyTitle="No Routes Found"
      emptyDescription={
        searchTerm
          ? `No routes match "${searchTerm}" in this depot.`
          : `No routes have been created for ${selectedDepot?.name || "this depot"} yet.`
      }
      emptyAction={
        searchTerm ? (
          <Button variant="neutral" size="sm" onClick={() => setSearchTerm("")}>
            Clear Search
          </Button>
        ) : canManage && selectedDepot && canV2 ? (
          <Button size="sm" onClick={handleAddV2Route}>
            <Plus data-icon="inline-start" />
            Create Route
          </Button>
        ) : undefined
      }
      footer={
        <MasterListPagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredRoutes.length}
          pageSize={LIST_PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="routes"
        />
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {paginatedRoutes.map((route) => {
        const isV1 = route.version === "1.0";
        const label = route.is_split_route
          ? `${route.route_number_1 || ""}${route.separation || "-"}${route.route_number_2 || ""}`
          : route.route_number || "Untitled";

        return (
          <MasterListItem
            key={route.id}
            id={`route-row-${route.id}`}
            selected={workspace.selectedId === route.id}
            onSelect={() => workspace.selectItem(route.id)}
            checked={selectedRouteIdsSet.has(route.id)}
            onCheckedChange={(checked) => handleSelectedChange(route.id, checked)}
            checkboxAriaLabel={`Select route ${label}`}
            title={<span className="font-mono">{label}</span>}
            subtitle={`${route.source || "Origin"} → ${route.destination || "Destination"}`}
            trailing={
              <Badge
                variant={isV1 ? "warning" : "brand"}
                className="text-[10px]"
              >
                {isV1 ? "V1" : "V2"}
              </Badge>
            }
            meta={
              <>
                {route.return && (
                  <Badge variant="outline" className="text-[10px]">
                    Return
                  </Badge>
                )}
                {route.via && <span className="truncate">Via {route.via}</span>}
              </>
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel = (
    <RouteDetailWorkspace
      route={workspace.selectedItem}
      allRoutes={rawRoutes}
      catalogStops={depotStops}
      canManage={canManage}
      canUsePAS={canUsePAS}
      onEdit={handleEditRoute}
      onDuplicate={handleDuplicateRoute}
      onReturn={handleReturnRoute}
      onDelete={handlePromptDeleteRoute}
      emptyAction={
        canManage && selectedDepot && canV2 ? (
          <Button size="sm" onClick={handleAddV2Route}>
            <Plus data-icon="inline-start" />
            Create Route
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <>
      <MasterDetailLayout master={masterPanel} detail={detailPanel} />

      {/* Delete Single Route Dialog */}
      <ConfirmAlertDialog
        open={Boolean(deletingRoute)}
        onOpenChange={(open) => !open && setDeletingRoute(null)}
        tone="destructive"
        title="Delete Route"
        description={
          <>
            This action cannot be undone. Are you sure you want to permanently delete route{" "}
            <strong className="text-foreground">"{deletingRoute?.route_number}"</strong>?
          </>
        }
        confirmLabel="Delete Route"
        loading={isDeletingSingle}
        onConfirm={handleConfirmDeleteRoute}
      />

      {/* Delete Multiple Routes Dialog */}
      <ConfirmAlertDialog
        open={isBulkDeleteOpen}
        onOpenChange={setIsBulkDeleteOpen}
        tone="destructive"
        title="Delete Selected Routes"
        description={
          <>
            This action cannot be undone. Are you sure you want to permanently delete{" "}
            <strong className="text-foreground">
              {selectedRouteIds.length} selected route(s)
            </strong>
            ?
          </>
        }
        confirmLabel={`Delete (${selectedRouteIds.length}) Routes`}
        loading={isDeletingBulk}
        onConfirm={handleConfirmBulkDelete}
      />

      {/* Mixed Version Export Conflict Dialog */}
      <MixedVersionExportDialog
        open={isMixedVersionDialogOpen}
        onOpenChange={setIsMixedVersionDialogOpen}
      />

      {/* Signboard Wi-Fi Transfer Dialog */}
      {canWifiTransfer && <WifiTransferDialog />}

      {/* V2 Routes Excel Import Dialog */}
      {selectedDepot && activeOrgId && (
        <ExcelImportDialog
          open={isImportV2Open}
          onOpenChange={setIsImportV2Open}
          entity="routes_v2"
          title="Import V2 Routes from Excel"
          description={`Batch create V2 routes for ${selectedDepot.name} with default board layouts, bitmaps, and PAS records in a single atomic transaction.`}
          sampleRows={[
            {
              route_number: "500CA",
              source: "Majestic",
              destination: "Banashankari",
              via: "Corporation - Jayanagar",
              is_split_route: "false",
              route_number_1: "",
              route_number_2: "",
              separation: "-",
              return: "false",
              format: "two",
              board_height: "16",
              board_width: "160",
              front_format: "two",
              front_height: "32",
              front_width: "192",
              rear_format: "single",
              rear_height: "16",
              rear_width: "96",
              side_format: "two",
              side_height: "16",
              side_width: "160",
              side_b_format: "two",
              side_b_height: "16",
              side_b_width: "160",
              internal_format: "single",
              internal_height: "16",
              internal_width: "160",
              languages: "en,kn",
            },
          ]}
          validateRows={(headers, rawRows) =>
            validateV2RouteImportRows({
              headers,
              rawRows,
              existingRoutes: ((routesData?.data as IRoute[]) || []).map((r) => ({
                route_number: r.route_number,
                return: r.return,
              })),
            })
          }
          onImportBatch={async (items) => {
            const [stageColRes, sideBColRes, stopsRes, stageAudiosRes] = await Promise.all([
              supabase.from("routes").select("stage_audios").limit(1),
              supabase.from("routes").select("side_b").limit(1),
              canUsePAS
                ? supabase
                    .from("stops")
                    .select("*, stop_audios(id, url, file_name, file_size)")
                    .eq("depot_id", selectedDepot.id)
                : Promise.resolve({ data: [] }),
              canUsePAS
                ? supabase.from("stage_audios").select("*")
                : Promise.resolve({ data: [] }),
            ]);

            const includeStageAudiosColumn = !stageColRes.error;
            const includeSideBColumn = !sideBColRes.error;
            const { payloads, failedBitmaps } = await buildV2RoutesBatchPayloads({
              items,
              organizationId: activeOrgId,
              depotId: selectedDepot.id,
              createdBy: user?.id || "",
              canUsePAS,
              includeStageAudiosColumn,
              includeSideBColumn,
              depotStops: (stopsRes as any)?.data || [],
              stageAudios: (stageAudiosRes as any)?.data || [],
              getFontFamily: getFontFileByLanguage,
            });

            const { error } = await supabase.from("routes").insert(payloads);
            if (error) {
              throw new Error(
                error.code === "23505"
                  ? "One or more route numbers already exist in this depot."
                  : error.message
              );
            }

            if (failedBitmaps > 0) {
              notify.warning(
                `${failedBitmaps} slide text bitmap(s) could not be generated. Open those routes to regenerate bitmaps.`
              );
            }
            await refetchRoutes();
            notify.success(`Imported ${payloads.length} V2 route(s)`);
          }}
        />
      )}
    </>
  );
}

export default RoutesPage;
