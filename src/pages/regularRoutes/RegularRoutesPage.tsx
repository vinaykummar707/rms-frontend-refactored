import { useState, useMemo, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { cn } from "cn";
import { useAuthStore } from "@/core/auth/authStore";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS, FEATURES } from "@/core/access/registry";
import { routeCrud } from "@/features/routes/api/routeCrud";
import { useStops } from "@/features/stops/hooks/useStops";
import {
  createReturnRoute,
  duplicateRoute,
  exportRoutes,
  type RouteExportFormat,
} from "@/features/routes/services/routeService";
import { sortByLatestCreated } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import { useFontFileByLanguage } from "@/shared/utils/getFontFileByLanguage";
import type { IRoute } from "@/shared/types/route";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import {
  MasterDetailLayout,
  MasterListItem,
  MasterListPagination,
  MasterListPanel,
  useMasterDetailState,
} from "@/components/master-detail";
import { RouteDetailWorkspace } from "@/pages/routes/components/RouteDetailWorkspace";
import { RouteExportButton } from "@/pages/routes/components/RouteExportButton";
import { MixedVersionExportDialog } from "@/pages/routes/components/MixedVersionExportDialog";
import {
  WifiTransferStatusBadge,
  WifiTransferDialog,
  useWifiTransferStore,
} from "@/features/wifiTransfer";
import { isSaveCancelled } from "@/shared/utils/fileSystemExport";
import {
  Navigation,
  Plus,
  RefreshCw,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

const LIST_PAGE_SIZE = 20;

export function RegularRoutesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const user = useAuthStore((state) => state.user);
  const {
    routeAccess,
    isRegularCustomer: isRegular,
    isSuperAdmin: isSuper,
    can,
    hasFeature,
  } = useAccess();
  const canManage = can(PERMISSIONS.REGULAR_ROUTES_MANAGE);
  const canV1 = can(PERMISSIONS.ROUTES_V1);
  const canV2 = can(PERMISSIONS.ROUTES_V2);
  const canWifiTransfer = can(PERMISSIONS.ROUTES_WIFI_TRANSFER);
  const canUsePAS = isSuper || hasFeature(FEATURES.PAS);
  const getFontFileByLanguage = useFontFileByLanguage();

  const highlightRouteId =
    searchParams.get("highlightRouteId") || searchParams.get("routeId");

  // State
  const [searchTerm, setSearchTerm] = useState("");
  const [createdBySearch, setCreatedBySearch] = useState("");
  const [versionFilter, setVersionFilter] = useState<"all" | "v1" | "v2">("all");
  const [selectedRouteIds, setSelectedRouteIds] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [pasManualStop, setPasManualStop] = useState<"0" | "1" | "2">("1");
  const [currentPage, setCurrentPage] = useState(1);

  // Dialogs (Destructive / Export Conflict only)
  const [deletingRoute, setDeletingRoute] = useState<IRoute | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isMixedVersionDialogOpen, setIsMixedVersionDialogOpen] = useState(false);

  // Auto-open route creation if URL has ?create=true
  useEffect(() => {
    if (searchParams.get("create") === "true") {
      setSearchParams({}, { replace: true });
      if (routeAccess.isV1Only) {
        navigate("/routes/create-v1");
      } else {
        navigate("/routes/create");
      }
    }
  }, [searchParams, routeAccess.isV1Only, navigate, setSearchParams]);

  // Query: if Regular, only user's own routes. If Super Admin, all standalone routes (depot_id is null)
  const {
    data: routesData,
    refetch: refetchRoutes,
    isLoading: isRoutesLoading,
  } = routeCrud.useList({
    filters: isRegular
      ? {
          created_by: user?.id || "",
        }
      : {},
    orderBy: { column: "created_at", ascending: false },
    custom(query) {
      let q = query.select(`*, created_by_user:created_by (email)`);
      if (isSuper) {
        q = q.is("depot_id", null);
      }
      return q;
    },
    skip: isRegular ? !user?.id : false,
  });

  const { mutateAsync: deleteRouteMutation, isPending: isDeletingSingle } =
    routeCrud.useDelete();
  const { mutateAsync: deleteSelectedRoutesMutation, isPending: isDeletingBulk } =
    routeCrud.useDeleteAll();

  const rawRoutes = useMemo(() => {
    const list = (routesData?.data as IRoute[]) || [];
    return sortByLatestCreated(list);
  }, [routesData]);

  // Version Filter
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

  // Search Filter
  const filteredRoutes = useMemo(() => {
    let result = versionFilteredRoutes;

    const creatorQuery = createdBySearch.trim().toLowerCase();
    if (creatorQuery) {
      result = result.filter((r) =>
        (r.created_by_user?.email || "").toLowerCase().includes(creatorQuery)
      );
    }

    const query = searchTerm.trim().toLowerCase();
    if (query) {
      result = result.filter((r) => {
        const routeNum = (r.route_number || "").toLowerCase();
        const routeNum1 = (r.route_number_1 || "").toLowerCase();
        const routeNum2 = (r.route_number_2 || "").toLowerCase();
        const source = (r.source || "").toLowerCase();
        const destination = (r.destination || "").toLowerCase();
        const via = (r.via || "").toLowerCase();
        const email = (r.created_by_user?.email || "").toLowerCase();

        return (
          routeNum.includes(query) ||
          routeNum1.includes(query) ||
          routeNum2.includes(query) ||
          source.includes(query) ||
          destination.includes(query) ||
          via.includes(query) ||
          email.includes(query)
        );
      });
    }

    return result;
  }, [versionFilteredRoutes, searchTerm, createdBySearch]);

  const selectedRouteIdsSet = useMemo(
    () => new Set(selectedRouteIds),
    [selectedRouteIds]
  );

  const selectedRouteObjects = useMemo(() => {
    if (selectedRouteIds.length === 0) return [];
    return rawRoutes.filter((route) => selectedRouteIdsSet.has(route.id));
  }, [rawRoutes, selectedRouteIdsSet]);

  // Auto-focus, select, and scroll to highlighted route from navigation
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

  // Navigation handlers
  const handleAddV1Route = () => {
    navigate("/routes/create-v1");
  };

  const handleAddV2Route = () => {
    navigate("/routes/create");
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
      navigate(`/routes/create-v1/${routeId}`);
    } else {
      if (!canV2) {
        notify.error("You do not have permission to edit V2 routes");
        return;
      }
      navigate(`/routes/create/${routeId}`);
    }
  };

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await refetchRoutes();
      notify.success("Routes refreshed successfully");
    } catch {
      notify.error("Failed to refresh routes");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDuplicateRoute = async (routeId: string, suffix: string = "D") => {
    try {
      const duplicated = await duplicateRoute(routeId, suffix, user?.id);
      notify.success(`Route duplicated as "${duplicated.route_number}"`);
      refetchRoutes();
    } catch (error: any) {
      if (error?.code === "23505" || error?.message?.includes("23505")) {
        notify.error("A route with this number already exists in your account.");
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

  const handleConfirmBulkDelete = async () => {
    if (selectedRouteIds.length === 0) return;
    try {
      await deleteSelectedRoutesMutation(selectedRouteIds);
      notify.success(`${selectedRouteIds.length} route(s) deleted successfully`);
      setSelectedRouteIds([]);
      setIsBulkDeleteOpen(false);
      refetchRoutes();
    } catch (error: any) {
      notify.error(error?.message || "Failed to delete selected routes");
    }
  };

  const handleExportSelectedRoutes = (requestedFormat?: "pis" | "pas") => {
    if (selectedRouteObjects.length === 0) {
      notify.warning("No routes selected for export");
      return;
    }

    const hasV1 = selectedRouteObjects.some((r) => r.version === "1.0");
    const hasV2 = selectedRouteObjects.some((r) => r.version !== "1.0");

    if (hasV1 && hasV2) {
      setIsMixedVersionDialogOpen(true);
      return;
    }

    if (requestedFormat === "pas") {
      if (hasV1) {
        notify.warning("PAS package export only supports V2 routes.");
        return;
      }
      executeExport("pas");
      return;
    }

    executeExport(hasV1 ? "v1" : "v2");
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
        fileNamePrefix: "regular_routes",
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

  const v1Count = useMemo(
    () => rawRoutes.filter((r) => r.version === "1.0").length,
    [rawRoutes]
  );
  const v2Count = useMemo(
    () => rawRoutes.filter((r) => r.version !== "1.0").length,
    [rawRoutes]
  );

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

  const selectedRoute = workspace.selectedItem;
  const previewOwnerId = isRegular
    ? user?.id || null
    : selectedRoute?.created_by || null;
  const { stops: previewCatalogStops } = useStops(null, null, {
    isRegular: true,
    createdBy: previewOwnerId,
    skip: !canUsePAS || !selectedRoute || !previewOwnerId,
  });

  const totalPages = Math.max(1, Math.ceil(filteredRoutes.length / LIST_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedRoutes = useMemo(() => {
    const start = (safePage - 1) * LIST_PAGE_SIZE;
    return filteredRoutes.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredRoutes, safePage]);

  const allSelected =
    filteredRoutes.length > 0 &&
    filteredRoutes.every((r) => selectedRouteIdsSet.has(r.id));

  const masterPanel = (
    <MasterListPanel
      title={isRegular ? "My Routes" : "Regular Routes"}
      icon={<Navigation />}
      count={filteredRoutes.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search route number, source, destination..."
      filters={
        <div className="flex flex-col gap-2">
          {!isRegular && (
            <InputGroup className="w-full">
              <InputGroupAddon align="inline-start">
                <UserIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                value={createdBySearch}
                onChange={(e) => setCreatedBySearch(e.target.value)}
                placeholder="Filter by creator email..."
              />
              {createdBySearch && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    variant="neutral"
                    onClick={() => setCreatedBySearch("")}
                    aria-label="Clear creator search"
                  >
                    <X className="size-3.5" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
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
                aria-label="Select all regular routes"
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
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label="Refresh regular routes"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && canV1 && (
            <Button
              variant={canV2 ? "secondary" : "primary"}
              size="sm"
              onClick={handleAddV1Route}
            >
              <Plus data-icon="inline-start" />
              {canV2 ? "V1" : "Add"}
            </Button>
          )}
          {canManage && canV2 && (
            <Button size="sm" onClick={handleAddV2Route}>
              <Plus data-icon="inline-start" />
              {canV1 ? "V2" : "Add"}
            </Button>
          )}
        </>
      }
      isLoading={isRoutesLoading}
      isEmpty={filteredRoutes.length === 0}
      emptyIcon={<Navigation className="size-5 text-muted-foreground" />}
      emptyTitle={rawRoutes.length === 0 ? "No Routes Found" : "No Matching Routes"}
      emptyDescription={
        rawRoutes.length === 0
          ? isRegular
            ? "You haven't created any standalone routes yet."
            : "No regular customer routes have been created on the system yet."
          : `No routes matched "${[searchTerm, createdBySearch]
              .filter(Boolean)
              .join(" / ")}".`
      }
      emptyAction={
        searchTerm || createdBySearch ? (
          <Button
            variant="neutral"
            size="sm"
            onClick={() => {
              setSearchTerm("");
              setCreatedBySearch("");
            }}
          >
            Clear Search
          </Button>
        ) : canManage && canV2 ? (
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
              <Badge variant={isV1 ? "warning" : "brand"} className="text-[10px]">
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
                {!isRegular && route.created_by_user?.email && (
                  <span className="truncate">{route.created_by_user.email}</span>
                )}
              </>
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel = (
    <RouteDetailWorkspace
      route={selectedRoute}
      allRoutes={rawRoutes}
      catalogStops={previewCatalogStops}
      canManage={canManage}
      canUsePAS={canUsePAS}
      onEdit={handleEditRoute}
      onDuplicate={handleDuplicateRoute}
      onReturn={handleReturnRoute}
      onDelete={handlePromptDeleteRoute}
      emptyAction={
        canManage && canV2 ? (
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

      <MixedVersionExportDialog
        open={isMixedVersionDialogOpen}
        onOpenChange={setIsMixedVersionDialogOpen}
      />

      {canWifiTransfer && <WifiTransferDialog />}
    </>
  );
}

export default RegularRoutesPage;

