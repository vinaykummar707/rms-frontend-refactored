import { useState, useMemo, useEffect } from "react";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { RouteTable } from "@/pages/routes/components/RouteTable";
import { RouteExportButton } from "@/pages/routes/components/RouteExportButton";
import { MixedVersionExportDialog } from "@/pages/routes/components/MixedVersionExportDialog";
import { RoutePreviewMapDialog } from "@/pages/routes/components/RoutePreviewMapDialog";
import {
  WifiTransferStatusBadge,
  WifiTransferDialog,
  useWifiTransferStore,
} from "@/features/wifiTransfer";
import {
  Navigation,
  Plus,
  RefreshCw,
  Trash2,
  Search,
  User as UserIcon,
  X,
} from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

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

  // Dialogs
  const [previewRoute, setPreviewRoute] = useState<IRoute | null>(null);
  const [deletingRoute, setDeletingRoute] = useState<IRoute | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isMixedVersionDialogOpen, setIsMixedVersionDialogOpen] = useState(false);

  const previewOwnerId = isRegular ? user?.id || null : previewRoute?.created_by || null;
  const { stops: previewCatalogStops } = useStops(null, null, {
    isRegular: true,
    createdBy: previewOwnerId,
    skip: !canUsePAS || !previewRoute || !previewOwnerId,
  });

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
      });
      if (canWifiTransfer) {
        await useWifiTransferStore.getState().loadPendingPackage();
        useWifiTransferStore.getState().openDialog();
        notify.success(
          `Package prepared for Signboard Wi-Fi Transfer (${selectedRouteObjects.length} route(s))`
        );
      } else {
        notify.success(
          `Exported ${format.toUpperCase()} package (${selectedRouteObjects.length} route(s))`
        );
      }
      if (result.warningCount && result.warningCount > 0) {
        notify.warning(
          `PAS export completed with ${result.warningCount} warning(s).`
        );
      }
    } catch (error: any) {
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

  return (
    <PageContainer>
      <PageHeader
        title={isRegular ? "My Routes" : "Regular Customer Routes"}
        icon={<Navigation />}
        count={filteredRoutes.length}
        description={
          isRegular
            ? "Create and manage your standalone custom transit routes."
            : "View and manage standalone transit routes created by regular customers across the platform."
        }
        actions={
          <>
            {canWifiTransfer && <WifiTransferStatusBadge />}

            <Button
              variant="secondary"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing}
            >
              <RefreshCw
                data-icon="inline-start"
                className={cn(isRefreshing && "animate-spin")}
              />
              Refresh
            </Button>

            {canManage && canV1 && (
              <Button
                variant={canV2 ? "secondary" : "primary"}
                size="sm"
                onClick={handleAddV1Route}
              >
                <Plus data-icon="inline-start" />
                {canV1 && !canV2 ? "Add Route" : "V1 Add Route"}
              </Button>
            )}

            {canManage && canV2 && (
              <Button size="sm" onClick={handleAddV2Route}>
                <Plus data-icon="inline-start" />
                {canV2 && !canV1 ? "Add Route" : "V2 Add Route"}
              </Button>
            )}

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
                    size="sm"
                    onClick={() => setIsBulkDeleteOpen(true)}
                  >
                    <Trash2 data-icon="inline-start" />
                    <span className="tabular-nums">
                      Delete ({selectedRouteIds.length})
                    </span>
                  </Button>
                )}
              </>
            )}
          </>
        }
      />

      {/* Search Controls */}
      <div className="flex flex-col items-stretch gap-2.5 rounded-xl border border-border bg-card p-3.5 shadow-2xs sm:flex-row sm:items-center">
        <SearchInput
          containerClassName="min-w-[240px] flex-1"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search route number, terminal, stop..."
        />

        {!isRegular && (
          <InputGroup className="w-full sm:w-[230px]">
            <InputGroupAddon align="inline-start">
              <UserIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={createdBySearch}
              onChange={(e) => setCreatedBySearch(e.target.value)}
              placeholder="Search creator email..."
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
      </div>

      {/* Meta Bar: Record Count & Version Pills */}
      <div className="flex flex-col justify-between gap-3 text-xs text-muted-foreground sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 tabular-nums">
          <span>
            Showing <strong className="text-foreground">{filteredRoutes.length}</strong> of{" "}
            <strong className="text-foreground">{rawRoutes.length}</strong> records
          </span>

          {selectedRouteIds.length > 0 && (
            <Badge variant="secondary" className="tabular-nums">
              {selectedRouteIds.length} selected
            </Badge>
          )}
        </div>

        {(routeAccess.isDualUser || isSuper) && rawRoutes.length > 0 && (
          <ToggleGroup
            variant="outline"
            size="sm"
            value={[versionFilter]}
            onValueChange={(vals) => {
              const next = vals[0];
              if (next === "all" || next === "v1" || next === "v2") {
                setVersionFilter(next);
              }
            }}
            aria-label="Filter routes by version"
          >
            <ToggleGroupItem value="all" className="tabular-nums">
              All ({rawRoutes.length})
            </ToggleGroupItem>
            <ToggleGroupItem value="v1" className="tabular-nums">
              V1 ({v1Count})
            </ToggleGroupItem>
            <ToggleGroupItem value="v2" className="tabular-nums">
              V2 ({v2Count})
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>

      {/* Content Area */}
      {rawRoutes.length === 0 && !isRoutesLoading ? (
        <EmptyState
          icon={<Navigation className="size-5 text-muted-foreground" />}
          title="No Routes Found"
          description={
            isRegular
              ? "You haven't created any standalone routes yet. Get started by creating your first route."
              : "No regular customer routes have been created on the system yet."
          }
          action={
            canManage ? (
              <div className="flex items-center gap-2">
                {canV1 && (
                  <Button
                    size="sm"
                    variant={canV2 ? "neutral" : "primary"}
                    onClick={handleAddV1Route}
                  >
                    <Plus data-icon="inline-start" />
                    {canV1 && !canV2 ? "Create Route" : "Create V1 Route"}
                  </Button>
                )}
                {canV2 && (
                  <Button size="sm" onClick={handleAddV2Route}>
                    <Plus data-icon="inline-start" />
                    {canV2 && !canV1 ? "Create Route" : "Create V2 Route"}
                  </Button>
                )}
              </div>
            ) : undefined
          }
        />
      ) : filteredRoutes.length === 0 && !isRoutesLoading ? (
        <EmptyState
          icon={<Search className="size-5 text-muted-foreground" />}
          title="No Matching Routes"
          description={`No routes matched "${[searchTerm, createdBySearch]
            .filter(Boolean)
            .join(" / ")}". Try searching for a different keyword or reset the filter.`}
          action={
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
          }
        />
      ) : (
        <RouteTable
          routes={filteredRoutes}
          selectedRouteIds={selectedRouteIds}
          onSelectedChange={handleSelectedChange}
          onSelectAllChange={handleSelectAllChange}
          highlightedRouteId={highlightRouteId}
          onPreviewMap={canUsePAS ? setPreviewRoute : undefined}
          onEdit={handleEditRoute}
          onDuplicate={handleDuplicateRoute}
          onReturn={handleReturnRoute}
          onDelete={handlePromptDeleteRoute}
          canManage={canManage}
          isLoading={isRoutesLoading}
        />
      )}

      {canUsePAS && (
        <RoutePreviewMapDialog
          route={previewRoute}
          open={Boolean(previewRoute)}
          onOpenChange={(next) => {
            if (!next) setPreviewRoute(null);
          }}
          allRoutes={rawRoutes}
          catalogStops={previewCatalogStops}
          onEditRoute={canManage ? handleEditRoute : undefined}
        />
      )}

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
    </PageContainer>
  );
}

export default RegularRoutesPage;

