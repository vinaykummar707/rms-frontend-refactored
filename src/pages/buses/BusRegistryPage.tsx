import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import type { IBusCameraInput, IBusCreate, IBusUpdate, IBusWithCameras } from "@/shared/types/bus";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { BusTable } from "./components/BusTable";
import { BusDialog } from "./components/BusDialog";
import { DeleteBusDialog } from "./components/DeleteBusDialog";
import { BusLiveTelemetryMap } from "./components/BusLiveTelemetryMap";
import { ExcelImportDialog } from "@/components/common/ExcelImportDialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDepotBusLiveTelemetry } from "@/features/buses/hooks/useBusLiveTelemetry";
import { validateBusImportRows } from "@/shared/utils/excelImport";
import { downloadCsvFile } from "@/shared/utils/csvExport";
import { supabase } from "@/integrations/supabase/client";
import {
  Activity,
  Box,
  Building2,
  Bus,
  Download,
  FileSpreadsheet,
  Map as MapIcon,
  Plus,
  RefreshCw,
  Table2,
  Warehouse,
} from "lucide-react";

export function BusRegistryPage() {
  const navigate = useNavigate();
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
  const activeOrgName =
    selectedOrganization?.name || user?.organization?.name || "Organization";

  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const isDepotAdmin = viewScope === "depot";
  const canManage = can(PERMISSIONS.BUSES_MANAGE);
  const canExcelImport =
    !isPersonalScope && canManage && hasFeature(FEATURES.EXCEL_IMPORT);
  const canUseITMS = isSuperAdmin || hasFeature(FEATURES.ITMS);
  const canUseTelemetry =
    isSuperAdmin || (canUseITMS && hasFeature(FEATURES.ITMS_LIVE_TELEMETRY));

  const userRegionId = user?.region?.id || user?.region_id;
  const userDepotId = user?.depot?.id || user?.depot_id;

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<IBusWithCameras | null>(null);
  const [deletingBus, setDeletingBus] = useState<IBusWithCameras | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "map">("table");
  const [fleetScope, setFleetScope] = useState<"depot" | "org">("depot");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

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
    viewMode === "map" &&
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
      ]);
      notify.success("Bus registry refreshed");
    } catch {
      notify.error("Failed to refresh bus registry");
    } finally {
      setIsRefreshing(false);
    }
  };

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

  return (
    <PageContainer>
      <PageHeader
        title="Bus Registry"
        icon={<Bus />}
        count={isPersonalScope || selectedDepot ? buses.length : undefined}
        description={
          isPersonalScope
            ? "Manage your personal buses, controller Wi-Fi IPs, OBU telemetry IDs, and onboard cameras."
            : `Manage buses, Wi-Fi controller IPs, and attached camera IP configurations under ${activeOrgName}${
                selectedDepot ? ` — ${selectedDepot.name}` : ""
              }.`
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing || (!isPersonalScope && !activeOrgId)}
            >
              <RefreshCw
                data-icon="inline-start"
                className={cn(isRefreshing && "animate-spin")}
              />
              Refresh
            </Button>
            {(isPersonalScope || selectedDepot) && (
              <Button
                variant="neutral"
                size="sm"
                onClick={handleExportBuses}
                disabled={filteredBuses.length === 0}
                title={
                  selectedBusIds.length > 0
                    ? `Export ${selectedBusIds.length} selected buses`
                    : "Export all filtered buses as CSV"
                }
              >
                <Download data-icon="inline-start" />
                {selectedBusIds.length > 0
                  ? `Export (${selectedBusIds.length})`
                  : "Export CSV"}
              </Button>
            )}
            {canExcelImport && selectedDepot && (
              <Button
                variant="neutral"
                size="sm"
                onClick={() => setIsImportOpen(true)}
              >
                <FileSpreadsheet data-icon="inline-start" />
                Import Excel
              </Button>
            )}
            {canUseTelemetry && (isPersonalScope || selectedDepot) && buses.length > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate(`/home/buses/${buses[0].id}/telemetry`)}
              >
                <Activity data-icon="inline-start" />
                Live Telemetry Hub
              </Button>
            )}
            {canManage && (isPersonalScope || selectedDepot) && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingBus(null);
                  setIsDialogOpen(true);
                }}
              >
                <Plus data-icon="inline-start" />
                Add Bus
              </Button>
            )}
          </>
        }
      />

      {/* Action Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs lg:flex-row lg:items-end">
        <div className="flex max-w-3xl flex-1 flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <Field className="min-w-[240px] flex-1">
            <FieldLabel htmlFor="bus-search">Search</FieldLabel>
            <SearchInput
              id="bus-search"
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Search registration no, Wi-Fi IP, camera..."
            />
          </Field>

          {!isPersonalScope && regions.length > 0 && (
            <Field className="w-full shrink-0 sm:w-[190px]">
              <FieldLabel htmlFor="bus-region-select">Select Region</FieldLabel>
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
                <SelectTrigger id="bus-region-select" className="w-full">
                  <SelectValue>
                    {(val) =>
                      val ? regionMap.get(val) || "Select Region" : "Select Region"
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
            </Field>
          )}

          {!isPersonalScope && depots.length > 0 && (
            <Field className="w-full shrink-0 sm:w-[190px]">
              <FieldLabel htmlFor="bus-depot-select">Select Depot</FieldLabel>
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
                <SelectTrigger id="bus-depot-select" className="w-full">
                  <SelectValue>
                    {(val) =>
                      val ? depotMap.get(val) || "Select Depot" : "Select Depot"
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
            </Field>
          )}
        </div>

        {canUseTelemetry && (isPersonalScope || selectedDepot) && (
          <div className="flex items-center justify-between gap-2 lg:justify-end">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground lg:hidden">
              <Activity className="size-3.5 text-primary" />
              ITMS Live View
            </span>
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={[viewMode]}
              onValueChange={(nextValues) => {
                const next = nextValues[0];
                if (next === "table" || next === "map") {
                  setViewMode(next);
                }
              }}
              aria-label="Bus registry view mode"
            >
              <ToggleGroupItem value="table" aria-label="Table view">
                <Table2 className="size-3.5" data-icon="inline-start" />
                Table
              </ToggleGroupItem>
              <ToggleGroupItem value="map" aria-label="Live fleet map view">
                <MapIcon className="size-3.5" data-icon="inline-start" />
                Live Fleet Map
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}
      </div>

      {/* Main Content */}
      {!isPersonalScope && !activeOrgId ? (
        <EmptyState
          icon={<Building2 className="size-5 text-muted-foreground" />}
          title="No Organization Selected"
          description="Please select an active organization from the top switcher to view and manage buses."
        />
      ) : !isPersonalScope && !isRegionsLoading && regions.length === 0 ? (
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
      ) : !isPersonalScope && !isDepotsLoading && depots.length === 0 ? (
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
      ) : canUseTelemetry && viewMode === "map" ? (
        <BusLiveTelemetryMap
          buses={isOrgFleetMap ? orgFilteredBuses : filteredBuses}
          telemetryByBusId={telemetryByBusId}
          isLoading={
            (isOrgFleetMap ? isOrgBusesLoading : isBusesLoading) || isTelemetryLoading
          }
          onOpenTelemetry={(bus) => navigate(`/home/buses/${bus.id}/telemetry`)}
          fleetScope={isDepotAdmin || isPersonalScope ? "depot" : fleetScope}
          onFleetScopeChange={setFleetScope}
          canToggleScope={!isDepotAdmin && !isPersonalScope}
        />
      ) : (
        <BusTable
          buses={filteredBuses}
          isLoading={isBusesLoading || isRegionsLoading || isDepotsLoading}
          canManage={canManage}
          canUseITMS={canUseTelemetry}
          telemetryByBusId={telemetryByBusId}
          onOpenTelemetry={(bus) => navigate(`/home/buses/${bus.id}/telemetry`)}
          selectedBusIds={selectedBusIds}
          onToggleSelect={handleToggleBusSelect}
          onSelectAll={handleSelectAllBuses}
          onEdit={(bus) => {
            setEditingBus(bus);
            setIsDialogOpen(true);
          }}
          onDelete={(bus) => setDeletingBus(bus)}
        />
      )}

      {/* Create / Edit Dialog */}
      {(isPersonalScope || (activeOrgId && selectedRegion?.id && selectedDepot?.id)) && (
        <BusDialog
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          bus={editingBus}
          organizationId={isPersonalScope ? null : activeOrgId}
          regionId={isPersonalScope ? null : selectedRegion?.id}
          depotId={isPersonalScope ? null : selectedDepot?.id}
          depotName={isPersonalScope ? undefined : selectedDepot?.name}
          createdBy={personalCreatedBy}
          canUseITMS={canUseITMS}
          onSave={handleSaveBus}
        />
      )}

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
    </PageContainer>
  );
}

export default BusRegistryPage;
