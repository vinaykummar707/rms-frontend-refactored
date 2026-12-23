import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS, FEATURES } from "@/core/access/registry";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { busCrud } from "@/features/buses/api/busCrud";
import { useBuses } from "@/features/buses/hooks/useBuses";
import { notify } from "@/core/notifications/notificationService";
import { formatDate } from "@/shared/utils/dateUtils";
import {
  fetchBusWithCamerasById,
  formatPacketAge,
  getBusTelemetryStatus,
  type BusTelemetryStatus,
} from "@/features/buses/services/busTelemetryService";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import type {
  IBusCameraInput,
  IBusCreate,
  IBusUpdate,
  IBusWithCameras,
} from "@/shared/types/bus";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  DetailFieldGrid,
  DetailFieldRow,
  DetailMetricGrid,
  DetailSection,
  DetailWorkspacePanel,
  MasterDetailLayout,
  MasterListItem,
  MasterListPagination,
  MasterListPanel,
  useMasterDetailState,
} from "@/components/master-detail";
import { BusFormPanel } from "./components/BusFormPanel";
import { DeleteBusDialog } from "./components/DeleteBusDialog";
import { BusLiveTelemetryMap } from "./components/BusLiveTelemetryMap";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { MapMarker } from "@/components/maps/MapOverlays";
import { BusMapMarker } from "@/components/common/BusMapMarker";
import {
  BusTelemetrySections,
  type TelemetryViewTab,
} from "./components/BusTelemetrySections";
import { BusTelemetryReportsSection } from "./components/BusTelemetryReportsSection";
import { ExcelImportDialog } from "@/components/common/ExcelImportDialog";
import {
  useBusPacketStream,
  useDepotBusLiveTelemetry,
} from "@/features/buses/hooks/useBusLiveTelemetry";
import { validateBusImportRows } from "@/shared/utils/excelImport";
import { downloadCsvFile } from "@/shared/utils/csvExport";
import { supabase } from "@/integrations/supabase/client";
import {
  Activity,
  BarChart3,
  Box,
  Building2,
  Bus,
  Calendar,
  Camera,
  Copy,
  Cpu,
  Download,
  FileSpreadsheet,
  Gauge,
  LayoutDashboard,
  Map as MapIcon,
  Pencil,
  Plus,
  RefreshCw,
  Terminal,
  Trash2,
  Video,
  Warehouse,
  Waypoints,
  Wifi,
} from "lucide-react";

type BusDetailTab = "overview" | "reports" | TelemetryViewTab;

const TELEMETRY_BADGE_MAP: Record<
  BusTelemetryStatus,
  {
    label: string;
    variant: "success" | "info" | "destructive" | "warning" | "secondary";
  }
> = {
  moving: { label: "Moving", variant: "success" },
  idle: { label: "Idle", variant: "info" },
  fault: { label: "Fault", variant: "destructive" },
  offline: { label: "Offline", variant: "warning" },
  none: { label: "No Signal", variant: "secondary" },
};

const LIST_PAGE_SIZE = 20;

export function BusRegistryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkBusId = searchParams.get("busId");
  const deepLinkTabParam = searchParams.get("tab");
  const initialTab: BusDetailTab =
    deepLinkTabParam === "powertrain" ||
    deepLinkTabParam === "map" ||
    deepLinkTabParam === "cameras" ||
    deepLinkTabParam === "reports" ||
    deepLinkTabParam === "inspector"
      ? deepLinkTabParam
      : "overview";

  const {
    user,
    can,
    hasFeature,
    scopeOf,
    isSuperAdmin,
    isRegularCustomer,
  } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const { selectedDepot, setSelectedDepot } = useDepotStore();
  const selectedRegion = useRegionStore((state) => state.selectedRegion);
  const setSelectedRegionInStore = useRegionStore((state) => state.setSelectedRegion);

  const viewScope = scopeOf(PERMISSIONS.BUSES_VIEW);
  const isPersonalScope = isRegularCustomer || viewScope === "own";
  const personalCreatedBy = user?.user_id || user?.id || null;
  const personalOwnerIds = useMemo(
    () => [user?.user_id, user?.id].filter((id): id is string => Boolean(id)),
    [user?.user_id, user?.id]
  );

  const activeOrgId = isPersonalScope
    ? null
    : selectedOrganization?.id || user?.organization_id || user?.organization?.id;

  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const isDepotAdmin = viewScope === "depot";
  const canManage = can(PERMISSIONS.BUSES_MANAGE);
  const canViewRouteAssignments = can(PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW);
  const canExcelImport =
    !isPersonalScope && canManage && hasFeature(FEATURES.EXCEL_IMPORT);
  const canUseITMS = isSuperAdmin || hasFeature(FEATURES.ITMS);
  const canUseTelemetry =
    isSuperAdmin || (canUseITMS && hasFeature(FEATURES.ITMS_LIVE_TELEMETRY));

  const userRegionId = user?.region?.id || user?.region_id;
  const userDepotId = user?.depot?.id || user?.depot_id;

  const [deletingBus, setDeletingBus] = useState<IBusWithCameras | null>(null);
  const [showFleetMap, setShowFleetMap] = useState(false);
  const [fleetScope, setFleetScope] = useState<"depot" | "org">("depot");
  const [detailTab, setDetailTab] = useState<BusDetailTab>(initialTab);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const { data: deepLinkedBus } = useQuery({
    queryKey: ["bus-detail-with-cameras", deepLinkBusId ?? ""],
    enabled: Boolean(deepLinkBusId),
    staleTime: 30_000,
    queryFn: () => fetchBusWithCamerasById(deepLinkBusId!),
  });

  useEffect(() => {
    if (!canUseTelemetry) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [canUseTelemetry]);

  // Fetch Regions for active organization
  const {
    data: regionData,
    isLoading: isRegionsLoading,
    refetch: refetchRegions,
  } = regionCrud.useList({
    filters: { organization_id: activeOrgId || "" },
    orderBy: { column: "created_at", ascending: true },
    skip: !activeOrgId,
  });

  // Fetch Depots for selected region
  const {
    data: depotData,
    isLoading: isDepotsLoading,
    refetch: refetchDepots,
  } = depotCrud.useList({
    filters: { region_id: selectedRegion?.id || "" },
    orderBy: { column: "created_at", ascending: true },
    skip: !selectedRegion?.id,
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

  // Auto-select or validate Region
  useEffect(() => {
    if (!regionData) return;

    if (regions.length === 0) {
      if (selectedRegion) setSelectedRegionInStore(null);
      return;
    }

    if (isRegionOrDepotAdmin && userRegionId) {
      const assigned =
        regions.find((r) => r.id === userRegionId) || user?.region || null;
      if (assigned && selectedRegion?.id !== userRegionId) {
        setSelectedRegionInStore(assigned as any);
        return;
      }
    }

    const isSelectedRegionValid = regions.some((r) => r.id === selectedRegion?.id);
    if (!isSelectedRegionValid && regions.length > 0) {
      setSelectedRegionInStore(regions[0] || null);
    }
  }, [
    regions,
    regionData,
    selectedRegion,
    setSelectedRegionInStore,
    isRegionOrDepotAdmin,
    user,
    userRegionId,
  ]);

  // Auto-select or validate Depot
  useEffect(() => {
    if (!depotData) return;

    if (depots.length === 0) {
      if (selectedDepot) setSelectedDepot(null);
      return;
    }

    if (isDepotAdmin && userDepotId) {
      const assigned =
        depots.find((d) => d.id === userDepotId) || user?.depot || null;
      if (assigned && selectedDepot?.id !== userDepotId) {
        setSelectedDepot(assigned as any);
        return;
      }
    }

    const isSelectedDepotValid = depots.some((d) => d.id === selectedDepot?.id);
    if (!isSelectedDepotValid && depots.length > 0) {
      setSelectedDepot(depots[0] || null);
    }
  }, [
    depots,
    depotData,
    selectedDepot,
    setSelectedDepot,
    isDepotAdmin,
    user,
    userDepotId,
  ]);

  const {
    buses,
    filteredBuses,
    isLoading: isBusesLoading,
    searchTerm,
    setSearchTerm,
    handleCreate,
    handleUpdate,
    handleDelete,
    refetch: refetchBuses,
    isDeleting,
  } = useBuses(
    isPersonalScope ? null : selectedDepot?.id,
    isPersonalScope ? null : activeOrgId,
    {
      isRegular: isPersonalScope,
      createdByIds: personalOwnerIds,
    }
  );

  const isOrgFleetMap =
    !isPersonalScope &&
    canUseTelemetry &&
    showFleetMap &&
    fleetScope === "org" &&
    !isDepotAdmin;

  const {
    data: orgBusData,
    isLoading: isOrgBusesLoading,
    refetch: refetchOrgBuses,
  } = busCrud.useList({
    columns: "*, bus_cameras(*)",
    filters: {
      organization_id: activeOrgId || "",
      ...(isRegionOrDepotAdmin && userRegionId ? { region_id: userRegionId } : {}),
    },
    orderBy: { column: "created_at", ascending: false },
    skip: !isOrgFleetMap || !activeOrgId,
  });

  const orgFilteredBuses = useMemo(() => {
    const list = (orgBusData?.data as IBusWithCameras[]) || [];
    if (!searchTerm.trim()) return list;
    const q = searchTerm.toLowerCase();
    return list.filter(
      (b) =>
        b.registration_number.toLowerCase().includes(q) ||
        (b.wifi_ip || "").toLowerCase().includes(q) ||
        (b.device_id || "").toLowerCase().includes(q) ||
        (b.bus_cameras || []).some(
          (c) =>
            c.camera_ip.toLowerCase().includes(q) ||
            (c.label || "").toLowerCase().includes(q) ||
            (c.maker || "").toLowerCase().includes(q) ||
            (c.serial_number || "").toLowerCase().includes(q)
        )
    );
  }, [orgBusData, searchTerm]);

  const personalBusIds = useMemo(
    () => (isPersonalScope ? buses.map((b) => b.id) : []),
    [isPersonalScope, buses]
  );

  const {
    telemetryByBusId,
    isLoading: isTelemetryLoading,
    refetch: refetchTelemetry,
  } = useDepotBusLiveTelemetry({
    depotId: isPersonalScope ? null : isOrgFleetMap ? undefined : selectedDepot?.id,
    organizationId: isPersonalScope ? null : activeOrgId,
    busIds: personalBusIds,
    enabled:
      canUseTelemetry &&
      (isPersonalScope
        ? personalBusIds.length > 0
        : isOrgFleetMap
          ? Boolean(activeOrgId)
          : Boolean(selectedDepot?.id)),
  });

  const handleSaveBus = async (
    payload: IBusCreate | IBusUpdate,
    cameras: IBusCameraInput[],
    existingBusId?: string
  ) => {
    if (existingBusId) {
      return handleUpdate(existingBusId, payload as IBusUpdate, cameras);
    }
    return handleCreate(payload as IBusCreate, cameras);
  };

  const handleConfirmDelete = async () => {
    if (!deletingBus) return;
    try {
      await handleDelete(deletingBus);
      setDeletingBus(null);
    } catch {
      // Notification handled in hook
    }
  };

  const [selectedBusIds, setSelectedBusIds] = useState<string[]>([]);

  const handleToggleBusSelect = (id: string) => {
    setSelectedBusIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllBuses = (checked: boolean) => {
    setSelectedBusIds(checked ? filteredBuses.map((b) => b.id) : []);
  };

  const handleExportBuses = () => {
    const targetBuses =
      selectedBusIds.length > 0
        ? filteredBuses.filter((b) => selectedBusIds.includes(b.id))
        : filteredBuses;
    if (targetBuses.length === 0) {
      notify.info("No buses available to export.");
      return;
    }

    downloadCsvFile(
      `buses-${selectedDepot?.name || "export"}-${Date.now()}.csv`,
      ["Registration Number", "Wi-Fi IP", "Camera IPs", "Status", "Created At"],
      targetBuses.map((b) => [
        b.registration_number,
        b.wifi_ip || "",
        (b.bus_cameras || []).map((c) => `${c.label || "Cam"}: ${c.camera_ip}`).join(" | "),
        b.active !== false ? "Active" : "Inactive",
        b.created_at || "",
      ])
    );
    notify.success(`Exported ${targetBuses.length} bus record(s) to CSV`);
  };

  const getId = useCallback((b: IBusWithCameras) => b.id, []);
  const workspace = useMasterDetailState({
    items: filteredBuses,
    getId,
  });

  const selectedBus = workspace.selectedItem;

  const {
    packets: selectedBusPackets,
    isLoading: isSelectedPacketsLoading,
    refetch: refetchSelectedPackets,
  } = useBusPacketStream(
    selectedBus?.id,
    canUseTelemetry &&
      !showFleetMap &&
      workspace.mode === "view" &&
      Boolean(selectedBus?.id)
  );

  // Sync deep-link query params (?busId=...&tab=...) once the bus list loads
  useEffect(() => {
    if (!deepLinkBusId) return;
    if (deepLinkedBus?.region_id && regions.length > 0) {
      const targetRegion = regions.find((r) => r.id === deepLinkedBus.region_id);
      if (targetRegion && selectedRegion?.id !== targetRegion.id) {
        setSelectedRegionInStore(targetRegion);
        return;
      }
    }
    if (deepLinkedBus?.depot_id && depots.length > 0) {
      const targetDepot = depots.find((d) => d.id === deepLinkedBus.depot_id);
      if (targetDepot && selectedDepot?.id !== targetDepot.id) {
        setSelectedDepot(targetDepot);
        return;
      }
    }
    if (filteredBuses.some((b) => b.id === deepLinkBusId)) {
      workspace.selectItem(deepLinkBusId);
      setSearchParams({}, { replace: true });
    }
  }, [
    deepLinkBusId,
    deepLinkedBus,
    regions,
    depots,
    selectedRegion?.id,
    selectedDepot?.id,
    setSelectedRegionInStore,
    setSelectedDepot,
    filteredBuses,
    workspace,
    setSearchParams,
  ]);

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        ...(!isPersonalScope && activeOrgId ? [refetchRegions(), refetchDepots()] : []),
        refetchBuses(),
        ...(isOrgFleetMap ? [refetchOrgBuses()] : []),
        ...(canUseTelemetry && (isPersonalScope || isOrgFleetMap || selectedDepot?.id)
          ? [refetchTelemetry()]
          : []),
        ...(canUseTelemetry && selectedBus?.id ? [refetchSelectedPackets()] : []),
      ]);
      notify.success("Bus registry & live telemetry refreshed");
    } catch {
      notify.error("Failed to refresh bus registry");
    } finally {
      setIsRefreshing(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredBuses.length / LIST_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedBuses = useMemo(() => {
    const start = (safePage - 1) * LIST_PAGE_SIZE;
    return filteredBuses.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredBuses, safePage]);

  const copyValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify.info(`Copied ${label}: ${value}`);
    } catch {
      notify.error("Failed to copy to clipboard");
    }
  };

  const allSelected =
    filteredBuses.length > 0 &&
    filteredBuses.every((b) => selectedBusIds.includes(b.id));

  if (!isPersonalScope && !activeOrgId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Building2 className="size-5 text-muted-foreground" />}
            title="No Organization Selected"
            description="Please select an active organization from the top switcher to view and manage buses."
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
            icon={<Box className="size-5 text-muted-foreground" />}
            title="No Regions Found"
            description="Create a region and depot first before registering buses."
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
            icon={<Warehouse className="size-5 text-muted-foreground" />}
            title="No Depots in Region"
            description={`Create a depot under ${selectedRegion?.name ?? "this region"} to register buses.`}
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

  const selectedTelemetry = selectedBus
    ? telemetryByBusId.get(selectedBus.id)
    : undefined;
  const selectedTelemetryStatus = selectedBus
    ? getBusTelemetryStatus(selectedTelemetry, nowMs)
    : "none";

  const masterPanel = (
    <MasterListPanel
      title="Bus Registry"
      icon={<Bus />}
      count={filteredBuses.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search reg no, Wi-Fi IP, camera..."
      filters={
        !isPersonalScope && (regions.length > 0 || depots.length > 0) ? (
          <div className="grid grid-cols-2 gap-2">
            {regions.length > 0 && (
              <Select
                value={selectedRegion?.id ?? ""}
                onValueChange={(val) => {
                  if (!val) return;
                  const match = regions.find((r) => r.id === val) || null;
                  setSelectedRegionInStore(match);
                }}
                disabled={isRegionOrDepotAdmin || isRegionsLoading}
                items={regionItems}
              >
                <SelectTrigger aria-label="Select Region" className="w-full">
                  <SelectValue>
                    {(val) =>
                      val ? regionMap.get(val) || "Region" : "Region"
                    }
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
        ) : undefined
      }
      bulkActions={
        filteredBuses.length > 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(checked) => handleSelectAllBuses(Boolean(checked))}
                aria-label="Select all buses"
              />
              <span>
                {selectedBusIds.length > 0
                  ? `${selectedBusIds.length} selected`
                  : "Select all"}
              </span>
            </label>
            <Button
              variant="secondary"
              size="xs"
              onClick={handleExportBuses}
              disabled={filteredBuses.length === 0}
            >
              <Download data-icon="inline-start" />
              {selectedBusIds.length > 0
                ? `Export CSV (${selectedBusIds.length})`
                : "Export CSV"}
            </Button>
          </div>
        ) : undefined
      }
      headerActions={
        <>
          {canUseTelemetry && (isPersonalScope || selectedDepot) && (
            <Button
              variant={showFleetMap ? "primary" : "secondary"}
              size="icon-sm"
              onClick={() => setShowFleetMap((prev) => !prev)}
              aria-label="Toggle live fleet map"
              title="Live Fleet Map"
            >
              <MapIcon />
            </Button>
          )}
          {canExcelImport && selectedDepot && (
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => setIsImportOpen(true)}
              aria-label="Import buses from Excel"
              title="Import Excel"
            >
              <FileSpreadsheet />
            </Button>
          )}
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isRefreshing || (!isPersonalScope && !activeOrgId)}
            aria-label="Refresh bus registry"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && (isPersonalScope || selectedDepot) && (
            <Button
              size="sm"
              onClick={() => {
                setShowFleetMap(false);
                workspace.startCreate();
              }}
            >
              <Plus data-icon="inline-start" />
              Add
            </Button>
          )}
        </>
      }
      isLoading={isBusesLoading || isRegionsLoading || isDepotsLoading}
      isEmpty={filteredBuses.length === 0}
      emptyIcon={<Bus className="size-5 text-muted-foreground" />}
      emptyTitle="No buses registered"
      emptyDescription="No buses match the current depot or search criteria. Register a bus to assign its Wi-Fi IP and camera IP addresses."
      emptyAction={
        canManage && (isPersonalScope || selectedDepot) ? (
          <Button size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Add Bus
          </Button>
        ) : undefined
      }
      footer={
        <MasterListPagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredBuses.length}
          pageSize={LIST_PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="buses"
        />
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {paginatedBuses.map((bus) => {
        const cameras = bus.bus_cameras || [];
        const telemetry = telemetryByBusId.get(bus.id);
        const status = canUseTelemetry
          ? getBusTelemetryStatus(telemetry, nowMs)
          : null;
        const badge = status ? TELEMETRY_BADGE_MAP[status] : null;

        return (
          <MasterListItem
            key={bus.id}
            selected={
              !showFleetMap &&
              workspace.mode !== "create" &&
              workspace.selectedId === bus.id
            }
            onSelect={() => {
              setShowFleetMap(false);
              workspace.selectItem(bus.id);
            }}
            checked={selectedBusIds.includes(bus.id)}
            onCheckedChange={() => handleToggleBusSelect(bus.id)}
            checkboxAriaLabel={`Select bus ${bus.registration_number}`}
            inactive={bus.active === false}
            leading={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                <Bus className="size-4" />
              </span>
            }
            title={
              <span className="font-mono uppercase">{bus.registration_number}</span>
            }
            subtitle={bus.wifi_ip ? `Wi-Fi: ${bus.wifi_ip}` : "No Wi-Fi IP assigned"}
            trailing={
              <Badge
                variant={bus.active !== false ? "success" : "secondary"}
                className="text-[10px]"
              >
                {bus.active !== false ? "Active" : "Inactive"}
              </Badge>
            }
            meta={
              <>
                <Badge variant="secondary" className="tabular-nums text-[10px]">
                  <Camera data-icon="inline-start" />
                  {cameras.length}
                </Badge>
                {badge && (
                  <Badge variant={badge.variant} className="text-[10px]">
                    {badge.label}
                  </Badge>
                )}
              </>
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel =
    showFleetMap && canUseTelemetry ? (
      <DetailWorkspacePanel
        mode="view"
        icon={<MapIcon />}
        title="Live Fleet Telemetry Map"
        subtitle={
          isOrgFleetMap
            ? `Organization-wide fleet telemetry (${orgFilteredBuses.length} buses)`
            : `${selectedDepot?.name || "Personal"} fleet telemetry (${filteredBuses.length} buses)`
        }
        actions={
          <Button
            variant="neutral"
            size="sm"
            onClick={() => setShowFleetMap(false)}
          >
            Back to Bus Details
          </Button>
        }
      >
        <BusLiveTelemetryMap
          buses={isOrgFleetMap ? orgFilteredBuses : filteredBuses}
          telemetryByBusId={telemetryByBusId}
          isLoading={
            (isOrgFleetMap ? isOrgBusesLoading : isBusesLoading) ||
            isTelemetryLoading
          }
          onOpenTelemetry={(bus) => {
            setShowFleetMap(false);
            workspace.selectItem(bus.id);
            setDetailTab("powertrain");
          }}
          fleetScope={isDepotAdmin || isPersonalScope ? "depot" : fleetScope}
          onFleetScopeChange={setFleetScope}
          canToggleScope={!isDepotAdmin && !isPersonalScope}
        />
      </DetailWorkspacePanel>
    ) : workspace.mode === "create" || workspace.mode === "edit" ? (
      <BusFormPanel
        bus={workspace.mode === "edit" ? selectedBus : null}
        organizationId={isPersonalScope ? null : activeOrgId}
        regionId={isPersonalScope ? null : selectedRegion?.id}
        depotId={isPersonalScope ? null : selectedDepot?.id}
        depotName={isPersonalScope ? undefined : selectedDepot?.name}
        createdBy={personalCreatedBy}
        canUseITMS={canUseITMS}
        onCancel={workspace.cancelForm}
        onDirtyChange={workspace.setIsDirty}
        onSave={handleSaveBus}
        onSaved={(savedId) => workspace.completeSave(savedId)}
      />
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!selectedBus}
        emptyIcon={<Bus className="size-5 text-muted-foreground" />}
        emptyTitle="Select a bus"
        emptyDescription="Choose a bus from the left list to inspect its Wi-Fi controller IP, onboard cameras, and live CAN/GPS telemetry."
        emptyAction={
          canManage && (isPersonalScope || selectedDepot) ? (
            <Button size="sm" onClick={workspace.startCreate}>
              <Plus data-icon="inline-start" />
              Add Bus
            </Button>
          ) : undefined
        }
        icon={<Bus />}
        title={
          selectedBus ? (
            <span className="font-mono uppercase">
              {selectedBus.registration_number}
            </span>
          ) : undefined
        }
        subtitle={
          selectedBus
            ? `${selectedDepot?.name || "Personal Fleet"} · Registered ${formatDate(selectedBus.created_at)}`
            : undefined
        }
        badges={
          selectedBus && (
            <>
              <Badge variant={selectedBus.active !== false ? "success" : "secondary"}>
                {selectedBus.active !== false ? "Active" : "Inactive"}
              </Badge>
              {canUseTelemetry && (
                <Badge variant={TELEMETRY_BADGE_MAP[selectedTelemetryStatus].variant}>
                  {TELEMETRY_BADGE_MAP[selectedTelemetryStatus].label}
                </Badge>
              )}
            </>
          )
        }
        actions={
          selectedBus && (
            <>
              {canUseTelemetry && detailTab !== "overview" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-border bg-card text-foreground shadow-2xs hover:border-brand-border hover:bg-accent"
                  onClick={() => void handleRefresh()}
                  disabled={isRefreshing}
                >
                  <RefreshCw
                    data-icon="inline-start"
                    className={isRefreshing ? "animate-spin" : ""}
                  />
                  Refresh Stream
                </Button>
              )}
              {canViewRouteAssignments && (
                <Button
                  variant="secondary"
                  size="sm"
                  render={
                    <Link
                      to={`/home/route-assignments?busId=${selectedBus.id}`}
                    />
                  }
                  nativeButton={false}
                >
                  <Waypoints data-icon="inline-start" />
                  Route Assignments
                </Button>
              )}
              {canManage && (
                <>
                  <Button
                    variant="neutral"
                    size="sm"
                    onClick={() => workspace.startEdit(selectedBus.id)}
                  >
                    <Pencil data-icon="inline-start" />
                    Edit
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeletingBus(selectedBus)}
                  >
                    <Trash2 data-icon="inline-start" />
                    Delete
                  </Button>
                </>
              )}
            </>
          )
        }
      >
        {selectedBus && (
          <>
            {canUseTelemetry && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ToggleGroup
                  variant="outline"
                  size="sm"
                  spacing={0}
                  value={[detailTab]}
                  onValueChange={(vals) => {
                    const next = vals[0];
                    if (
                      next === "overview" ||
                      next === "powertrain" ||
                      next === "map" ||
                      next === "cameras" ||
                      next === "reports" ||
                      next === "inspector"
                    ) {
                      setDetailTab(next);
                    }
                  }}
                  aria-label="Bus workspace section"
                  className="w-full sm:w-auto"
                >
                  <ToggleGroupItem
                    value="overview"
                    className="flex-1 gap-1.5 px-3 text-xs sm:flex-none"
                  >
                    <LayoutDashboard className="size-3.5" />
                    <span>Overview</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="powertrain"
                    className="flex-1 gap-1.5 px-3 text-xs sm:flex-none"
                  >
                    <Gauge className="size-3.5" />
                    <span>Powertrain &amp; CAN</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="map"
                    className="flex-1 gap-1.5 px-3 text-xs sm:flex-none"
                  >
                    <MapIcon className="size-3.5" />
                    <span>GPS Map</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="cameras"
                    className="flex-1 gap-1.5 px-3 text-xs sm:flex-none tabular-nums"
                  >
                    <Video className="size-3.5" />
                    <span>Cameras ({(selectedBus.bus_cameras || []).length})</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="reports"
                    className="flex-1 gap-1.5 px-3 text-xs sm:flex-none"
                  >
                    <BarChart3 className="size-3.5" />
                    <span>Reports &amp; Alerts</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="inspector"
                    className="flex-1 gap-1.5 px-3 text-xs sm:flex-none tabular-nums"
                  >
                    <Terminal className="size-3.5" />
                    <span>Packets ({selectedBusPackets.length})</span>
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            )}

            {canUseTelemetry && detailTab !== "overview" ? (
              detailTab === "reports" ? (
                <BusTelemetryReportsSection bus={selectedBus} />
              ) : (
                <BusTelemetrySections
                  bus={selectedBus}
                  latestTelemetry={selectedTelemetry ?? null}
                  packets={selectedBusPackets}
                  isPacketsLoading={isSelectedPacketsLoading}
                  nowMs={nowMs}
                  activeView={detailTab}
                />
              )
            ) : (
              <>
            <DetailMetricGrid
              items={[
                {
                  label: "Fleet Status",
                  value: selectedBus.active !== false ? "Active" : "Inactive",
                  caption:
                    selectedBus.active !== false
                      ? "In depot service"
                      : "Temporarily offline",
                  icon: <Bus />,
                  tone: selectedBus.active !== false ? "success" : "warning",
                },
                {
                  label: "Wi-Fi Controller",
                  value: (
                    <span className="font-mono text-sm">
                      {selectedBus.wifi_ip || "Unassigned"}
                    </span>
                  ),
                  caption: selectedBus.wifi_ip
                    ? "Signboard IP ready"
                    : "Not configured",
                  icon: <Wifi />,
                  tone: selectedBus.wifi_ip ? "brand" : "neutral",
                },
                {
                  label: "Onboard Cameras",
                  value: (selectedBus.bus_cameras || []).length,
                  caption:
                    (selectedBus.bus_cameras || []).length === 1
                      ? "IP camera attached"
                      : "IP cameras attached",
                  icon: <Camera />,
                  tone: "info",
                },
                canUseTelemetry
                  ? {
                      label: "Live Telemetry",
                      value: TELEMETRY_BADGE_MAP[selectedTelemetryStatus].label,
                      caption: selectedTelemetry
                        ? `${Math.round(selectedTelemetry.speed_kmh ?? 0)} km/h · ${formatPacketAge(selectedTelemetry.recorded_at, nowMs)}`
                        : "Awaiting OBU signal",
                      icon: <Gauge />,
                      tone:
                        selectedTelemetryStatus === "moving"
                          ? "success"
                          : selectedTelemetryStatus === "idle"
                            ? "info"
                            : selectedTelemetryStatus === "fault"
                              ? "destructive"
                              : selectedTelemetryStatus === "offline"
                                ? "warning"
                                : "neutral",
                    }
                  : {
                      label: "Registered On",
                      value: formatDate(selectedBus.created_at),
                      caption: selectedDepot?.name || "Personal Fleet",
                      icon: <Calendar />,
                      tone: "neutral",
                    },
              ]}
            />

            <DetailSection
              title="Vehicle & Controller Details"
              description="Registration metadata, signboard Wi-Fi IP, and OBU telemetry identifier."
              icon={<Bus />}
              tone="brand"
            >
              <DetailFieldGrid columns={2}>
                <DetailFieldRow
                  label="Registration Number"
                  value={selectedBus.registration_number}
                  icon={<Bus />}
                  tone="brand"
                  mono
                />
                <DetailFieldRow
                  label="Wi-Fi IP Address"
                  icon={<Wifi />}
                  tone="info"
                  value={
                    selectedBus.wifi_ip ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md border border-info/30 bg-info-subtle/60 px-2 py-0.5 font-mono text-xs font-semibold text-info-subtle-foreground">
                          {selectedBus.wifi_ip}
                        </span>
                        <Button
                          type="button"
                          variant="neutral"
                          size="icon-xs"
                          onClick={() => copyValue(selectedBus.wifi_ip!, "Wi-Fi IP")}
                          aria-label="Copy Wi-Fi IP"
                        >
                          <Copy />
                        </Button>
                      </div>
                    ) : (
                      <span className="font-normal text-muted-foreground">
                        Not configured
                      </span>
                    )
                  }
                />
                {canUseITMS && (
                  <DetailFieldRow
                    label="OBU / CAN Unit ID"
                    value={selectedBus.device_id || "Not assigned"}
                    icon={<Cpu />}
                    mono
                  />
                )}
                <DetailFieldRow
                  label="Registered On"
                  value={formatDate(selectedBus.created_at)}
                  icon={<Calendar />}
                />
              </DetailFieldGrid>
            </DetailSection>

            {canUseTelemetry && (
              <DetailSection
                title="Live CAN & GPS Telemetry"
                description="Latest packet telemetry received from onboard hardware."
                icon={<Gauge />}
                tone={selectedTelemetry ? "success" : "info"}
                actions={
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setDetailTab("powertrain")}
                  >
                    <Activity data-icon="inline-start" />
                    Open Console
                  </Button>
                }
              >
                {selectedTelemetry ? (
                  <div className="space-y-4">
                    <DetailFieldGrid columns={3}>
                      <DetailFieldRow
                        label="Status"
                        icon={<Activity />}
                        tone={
                          selectedTelemetryStatus === "moving"
                            ? "success"
                            : selectedTelemetryStatus === "fault"
                              ? "destructive"
                              : "info"
                        }
                        value={
                          <Badge
                            variant={
                              TELEMETRY_BADGE_MAP[selectedTelemetryStatus].variant
                            }
                          >
                            {TELEMETRY_BADGE_MAP[selectedTelemetryStatus].label}
                          </Badge>
                        }
                      />
                      <DetailFieldRow
                        label="Speed"
                        icon={<Gauge />}
                        tone="brand"
                        value={`${Math.round(selectedTelemetry.speed_kmh ?? 0)} km/h`}
                        mono
                      />
                      <DetailFieldRow
                        label="Last Packet"
                        icon={<Calendar />}
                        value={formatPacketAge(selectedTelemetry.recorded_at, nowMs)}
                      />
                    </DetailFieldGrid>

                    {selectedTelemetry.latitude != null &&
                      selectedTelemetry.longitude != null &&
                      Number.isFinite(selectedTelemetry.latitude) &&
                      Number.isFinite(selectedTelemetry.longitude) && (
                        <div className="relative h-[220px] w-full overflow-hidden rounded-xl border border-border/80 bg-surface-sunken">
                          <GoogleMapView
                            key={`${selectedBus.id}-${selectedTelemetry.latitude}-${selectedTelemetry.longitude}`}
                            defaultCenter={{
                              lat: selectedTelemetry.latitude,
                              lng: selectedTelemetry.longitude,
                            }}
                            defaultZoom={15}
                            showLayerControls={false}
                            zoomControl={false}
                          >
                            <MapMarker
                              position={{
                                lat: selectedTelemetry.latitude,
                                lng: selectedTelemetry.longitude,
                              }}
                              anchor="center"
                              zIndex={10}
                            >
                              <BusMapMarker
                                label={selectedBus.registration_number}
                                bearing={selectedTelemetry.heading_deg}
                                hasFault={(selectedTelemetry.dtc_codes?.length ?? 0) > 0}
                                activePulse={selectedTelemetryStatus === "moving"}
                                size="md"
                                ariaLabel={`Last known location of ${selectedBus.registration_number}`}
                              />
                            </MapMarker>
                          </GoogleMapView>
                          <div className="pointer-events-auto absolute right-2.5 bottom-2.5 z-20">
                            <Button
                              type="button"
                              size="xs"
                              variant="primary"
                              onClick={() => setDetailTab("map")}
                            >
                              <MapIcon className="size-3" data-icon="inline-start" />
                              Full GPS Map &amp; Replay
                            </Button>
                          </div>
                        </div>
                      )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-surface-sunken/50 p-4">
                    <p className="text-xs text-muted-foreground">
                      No live telemetry packets received yet for this vehicle.
                    </p>
                    <Badge variant="secondary" className="text-[10px]">
                      Standby
                    </Badge>
                  </div>
                )}
              </DetailSection>
            )}

            <DetailSection
              title="Attached Cameras"
              description="Onboard IP cameras configured on this bus."
              icon={<Camera />}
              tone="info"
              actions={
                <Badge variant="info" className="tabular-nums">
                  {(selectedBus.bus_cameras || []).length} camera(s)
                </Badge>
              }
            >
              {(selectedBus.bus_cameras || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface-sunken/50 p-5 text-center">
                  <p className="text-xs text-muted-foreground">
                    No IP cameras attached to this vehicle.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(selectedBus.bus_cameras || []).map((cam, idx) => (
                    <div
                      key={cam.id || idx}
                      className="flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-brand-border"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-card px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground">
                            <Camera className="size-3.5" />
                          </span>
                          <span className="truncate text-sm font-semibold text-foreground">
                            {cam.label || `Camera #${idx + 1}`}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Badge variant="info" className="font-mono text-[10px]">
                            {cam.camera_ip}
                          </Badge>
                          <Button
                            type="button"
                            variant="neutral"
                            size="icon-xs"
                            onClick={() => copyValue(cam.camera_ip, "Camera IP")}
                            aria-label={`Copy camera IP ${cam.camera_ip}`}
                          >
                            <Copy />
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2.5 p-3.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {cam.maker ? (
                            <Badge variant="secondary" className="text-[11px]">
                              Maker: {cam.maker}
                            </Badge>
                          ) : null}
                          {cam.serial_number ? (
                            <Badge
                              variant="outline"
                              className="font-mono text-[11px]"
                            >
                              SN: {cam.serial_number}
                            </Badge>
                          ) : null}
                          {!cam.maker && !cam.serial_number && (
                            <span className="text-xs text-muted-foreground">
                              Standard IP camera configuration
                            </span>
                          )}
                        </div>

                        {canUseITMS && cam.stream_url && (
                          <div className="flex items-center gap-2 rounded-lg border border-brand-border/60 bg-brand-subtle/35 px-2.5 py-1.5 text-xs">
                            <Video className="size-3.5 shrink-0 text-brand-text" />
                            <span className="min-w-0 flex-1 truncate font-mono text-foreground">
                              {cam.stream_url}
                            </span>
                            {cam.stream_protocol && (
                              <Badge
                                variant="brand"
                                className="shrink-0 uppercase text-[10px]"
                              >
                                {cam.stream_protocol}
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </DetailSection>
              </>
            )}
          </>
        )}
      </DetailWorkspacePanel>
    );

  return (
    <>
      <MasterDetailLayout
        master={masterPanel}
        detail={detailPanel}
        unsavedDialogOpen={workspace.showUnsavedDialog}
        onConfirmDiscard={workspace.confirmDiscard}
        onDismissUnsaved={workspace.dismissUnsavedDialog}
      />

      {/* Delete Dialog */}
      <DeleteBusDialog
        bus={deletingBus}
        open={Boolean(deletingBus)}
        onOpenChange={(next) => {
          if (!next) setDeletingBus(null);
        }}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
      />

      {activeOrgId && selectedRegion && selectedDepot && (
        <ExcelImportDialog
          open={isImportOpen}
          onOpenChange={setIsImportOpen}
          entity="buses"
          title="Import Buses from Excel"
          description={`Batch register buses and camera IPs under ${selectedDepot.name} in a single atomic transaction.`}
          sampleRows={[
            {
              registration_number: "KA01F1234",
              region_name: selectedRegion.name,
              depot_name: selectedDepot.name,
              wifi_ip: "192.168.4.1",
              camera_ips: "192.168.1.50, 192.168.1.51",
              camera_labels: "Front Door, Rear Door",
              camera_serial_numbers: "SN-CAM-001, SN-CAM-002",
              camera_makers: "Hikvision, Dahua",
              camera_display_orders: "0, 1",
              active: "true",
            },
          ]}
          validateRows={(headers, rawRows) =>
            validateBusImportRows({
              headers,
              rawRows,
              organizationId: activeOrgId,
              defaultRegionId: selectedRegion.id,
              defaultDepotId: selectedDepot.id,
              regions,
              depots,
              existingRegistrationNumbers: (buses || []).map(
                (b) => b.registration_number
              ),
            })
          }
          onImportBatch={async (payloads) => {
            const { error } = await supabase.rpc("batch_import_buses", {
              p_buses: payloads,
            });
            if (error) throw new Error(error.message);
            await refetchBuses();
            notify.success(`Imported ${payloads.length} bus(es)`);
          }}
        />
      )}
    </>
  );
}

export default BusRegistryPage;
