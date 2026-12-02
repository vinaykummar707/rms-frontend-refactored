import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "cn";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { useBuses } from "@/features/buses/hooks/useBuses";
import { notify } from "@/core/notifications/notificationService";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import type { IBusCameraInput, IBusCreate, IBusUpdate, IBusWithCameras } from "@/shared/types/bus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { BusTable } from "./components/BusTable";
import { BusDialog } from "./components/BusDialog";
import { DeleteBusDialog } from "./components/DeleteBusDialog";
import {
  Box,
  Building2,
  Bus,
  Plus,
  RefreshCw,
  Search,
  Warehouse,
  X,
} from "lucide-react";

export function BusRegistryPage() {
  const { user, can, scopeOf } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const { selectedDepot, setSelectedDepot } = useDepotStore();
  const selectedRegion = useRegionStore((state) => state.selectedRegion);
  const setSelectedRegionInStore = useRegionStore((state) => state.setSelectedRegion);

  const activeOrgId =
    selectedOrganization?.id || user?.organization_id || user?.organization?.id;
  const activeOrgName =
    selectedOrganization?.name || user?.organization?.name || "Organization";

  const viewScope = scopeOf(PERMISSIONS.BUSES_VIEW);
  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const isDepotAdmin = viewScope === "depot";
  const canManage = can(PERMISSIONS.BUSES_MANAGE);

  const userRegionId = user?.region?.id || user?.region_id;
  const userDepotId = user?.depot?.id || user?.depot_id;

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<IBusWithCameras | null>(null);
  const [deletingBus, setDeletingBus] = useState<IBusWithCameras | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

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
  } = useBuses(selectedDepot?.id, activeOrgId);

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([refetchRegions(), refetchDepots(), refetchBuses()]);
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

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Bus className="h-6 w-6 text-primary" />
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Bus Registry
          </h1>
          {selectedDepot && (
            <Badge variant="secondary" className="text-[11px]">
              {buses.length} {buses.length === 1 ? "Bus" : "Buses"}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Manage buses, Wi-Fi controller IPs, and attached camera IP configurations under{" "}
          <strong className="text-foreground">{activeOrgName}</strong>
          {selectedDepot ? (
            <>
              {" "}
              —{" "}
              <span className="font-semibold text-foreground">
                {selectedDepot.name}
              </span>
            </>
          ) : null}
          .
        </p>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 max-w-3xl flex-wrap">
          {/* Search Input */}
          <div className="min-w-[240px]">
            <Field>
              <FieldLabel>Search</FieldLabel>
              <div className="relative">
                <Input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search registration no, Wi-Fi IP, camera..."
                  className="pl-9 pr-8 h-9 text-xs"
                />
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </Field>
          </div>

          {/* Region Select */}
          {regions.length > 0 && (
            <div className="w-full sm:w-[190px] shrink-0">
              <Field>
                <FieldLabel>Select Region</FieldLabel>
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
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue>
                      {(val) =>
                        val ? regionMap.get(val) || "Select Region" : "Select Region"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {visibleRegions.map((region) => (
                      <SelectItem
                        key={region.id}
                        value={region.id}
                        className="text-xs"
                      >
                        {region.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          )}

          {/* Depot Select */}
          {depots.length > 0 && (
            <div className="w-full sm:w-[190px] shrink-0">
              <Field>
                <FieldLabel>Select Depot</FieldLabel>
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
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue>
                      {(val) =>
                        val ? depotMap.get(val) || "Select Depot" : "Select Depot"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {visibleDepots.map((depot) => (
                      <SelectItem
                        key={depot.id}
                        value={depot.id}
                        className="text-xs"
                      >
                        {depot.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          )}
        </div>

        {/* Right Side: Action Buttons */}
        <div className="flex items-center gap-2 self-end lg:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing || !activeOrgId}
            className="h-9 gap-1.5 text-xs"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
            <span>Refresh</span>
          </Button>

          {canManage && selectedDepot && (
            <Button
              size="sm"
              onClick={() => {
                setEditingBus(null);
                setIsDialogOpen(true);
              }}
              className="h-9 gap-1.5 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Bus</span>
            </Button>
          )}
        </div>
      </div>

      {/* Main Content */}
      {!activeOrgId ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-12 text-center">
          <Building2 className="h-8 w-8 text-muted-foreground mb-3" />
          <h3 className="text-sm font-bold text-foreground">No Organization Selected</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
            Please select an active organization from the top switcher to view and manage buses.
          </p>
        </div>
      ) : !isRegionsLoading && regions.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-12 text-center">
          <Box className="h-8 w-8 text-muted-foreground mb-3" />
          <h3 className="text-sm font-bold text-foreground">No Regions Found</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
            Create a region and depot first before registering buses.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4 text-xs"
            render={<Link to="/home/regions" />}
          >
            Go to Regions
          </Button>
        </div>
      ) : !isDepotsLoading && depots.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-12 text-center">
          <Warehouse className="h-8 w-8 text-muted-foreground mb-3" />
          <h3 className="text-sm font-bold text-foreground">No Depots in Region</h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
            Create a depot under{" "}
            <strong className="text-foreground">{selectedRegion?.name}</strong> to register buses.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4 text-xs"
            render={<Link to="/home/depots" />}
          >
            Go to Depots
          </Button>
        </div>
      ) : (
        <BusTable
          buses={filteredBuses}
          isLoading={isBusesLoading || isRegionsLoading || isDepotsLoading}
          canManage={canManage}
          onEdit={(bus) => {
            setEditingBus(bus);
            setIsDialogOpen(true);
          }}
          onDelete={(bus) => setDeletingBus(bus)}
        />
      )}

      {/* Create / Edit Dialog */}
      {activeOrgId && selectedRegion?.id && selectedDepot?.id && (
        <BusDialog
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          bus={editingBus}
          organizationId={activeOrgId}
          regionId={selectedRegion.id}
          depotId={selectedDepot.id}
          depotName={selectedDepot.name}
          createdBy={user?.user_id || user?.id}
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
    </div>
  );
}

export default BusRegistryPage;
