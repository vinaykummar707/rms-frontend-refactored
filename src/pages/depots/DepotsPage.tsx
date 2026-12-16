import React, { useState, useMemo, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { cn } from "cn";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import {
  checkDepotNameDuplicate,
  getDepotDeleteImpactMessage,
} from "@/features/depots/services/depotService";
import { formatDate, sortByLatestCreated } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState, ErrorState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { ExcelImportDialog } from "@/components/common/ExcelImportDialog";
import { TerritoryCoverageMap } from "@/components/common/TerritoryCoverageMap";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDepotTerritoryStats } from "@/features/depots/hooks/useDepotTerritoryStats";
import type { DepotTerritorySummary } from "@/features/depots/utils/depotTerritory";
import { validateDepotImportRows } from "@/shared/utils/excelImport";
import { supabase } from "@/integrations/supabase/client";
import {
  Warehouse,
  Building2,
  Calendar,
  Pencil,
  Trash2,
  Plus,
  RefreshCw,
  Compass,
  Box,
  FileSpreadsheet,
  LayoutGrid,
  Map as MapIcon,
} from "lucide-react";

import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS, FEATURES } from "@/core/access/registry";

export function DepotsPage() {
  const navigate = useNavigate();
  const { user, isSuperAdmin, can, hasFeature, scopeOf } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const { selectedDepot, setSelectedDepot } = useDepotStore();
  const selectedRegion = useRegionStore(
    (state) => state.depotsPageRegion ?? state.selectedRegion
  );
  const setDepotsPageRegion = useRegionStore((state) => state.setDepotsPageRegion);
  const setGlobalSelectedRegion = useRegionStore((state) => state.setSelectedRegion);

  const activeOrgId =
    selectedOrganization?.id || user?.organization_id || user?.organization?.id;
  const activeOrgName =
    selectedOrganization?.name || user?.organization?.name || "Organization";

  const viewScope = scopeOf(PERMISSIONS.DEPOTS_VIEW);
  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const assignedDepotId = user?.depot?.id || user?.depot_id;
  const canManage = can(PERMISSIONS.DEPOTS_MANAGE);
  const canExcelImport = canManage && hasFeature(FEATURES.EXCEL_IMPORT);
  const canUsePAS = isSuperAdmin || hasFeature(FEATURES.PAS);

  // Filter & Search states
  const [searchTerm, setSearchTerm] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "map">("cards");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Dialog States
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createRegionId, setCreateRegionId] = useState("");
  const [createName, setCreateName] = useState("");
  const [createNameError, setCreateNameError] = useState("");
  const [createRegionError, setCreateRegionError] = useState("");

  const [editingDepot, setEditingDepot] = useState<IDepot | null>(null);
  const [editRegionId, setEditRegionId] = useState("");
  const [editName, setEditName] = useState("");
  const [editNameError, setEditNameError] = useState("");
  const [editRegionError, setEditRegionError] = useState("");

  const [deletingDepot, setDeletingDepot] = useState<IDepot | null>(null);
  const [deleteImpactMsg, setDeleteImpactMsg] = useState("");
  const [isLoadingImpact, setIsLoadingImpact] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Fetch Regions for this organization
  const { useList: useRegionList } = regionCrud;
  const {
    data: regionData,
    isLoading: isRegionsLoading,
    refetch: refetchRegions,
  } = useRegionList({
    filters: { organization_id: activeOrgId || "" },
    orderBy: { column: "created_at", ascending: true },
    skip: !activeOrgId,
  });

  const regions = useMemo(() => {
    return (regionData?.data as IRegion[]) || [];
  }, [regionData]);

  const regionMap = useMemo(() => {
    const map = new Map<string, string>();
    regions.forEach((r) => map.set(r.id, r.name));
    return map;
  }, [regions]);

  const regionItems = useMemo(() => {
    return regions.map((r) => ({ label: r.name, value: r.id }));
  }, [regions]);

  // Keep selectedRegion synchronized with available regions
  useEffect(() => {
    if (!regions || regions.length === 0) {
      if (selectedRegion) {
        setDepotsPageRegion(null);
      }
      return;
    }

    const userRegionId = user?.region?.id || user?.region_id;

    // Restricted users bound to their assigned region
    if (isRegionOrDepotAdmin && userRegionId) {
      const assigned =
        regions.find((r) => r.id === userRegionId) || user?.region || null;
      if (assigned && selectedRegion?.id !== userRegionId) {
        setDepotsPageRegion(assigned as any);
        return;
      }
    }

    const isSelectedRegionValid = regions.some(
      (r) => r.id === selectedRegion?.id
    );
    if (!isSelectedRegionValid && regions.length > 0) {
      setDepotsPageRegion(regions[0]);
    }
  }, [regions, selectedRegion, setDepotsPageRegion, isRegionOrDepotAdmin, user]);

  // Fetch Depots for this organization & selected region
  const { useList: useDepotList, useCreate, useUpdate, useDelete } = depotCrud;
  const {
    data: depotData,
    isLoading: isDepotsLoading,
    isError,
    refetch: refetchDepots,
  } = useDepotList({
    filters: {
      organization_id: activeOrgId || "",
      region_id: selectedRegion?.id || "",
    },
    orderBy: { column: "created_at", ascending: false },
    skip: !activeOrgId || !selectedRegion?.id,
  });

  const { mutateAsync: createDepot, isPending: isCreating } = useCreate();
  const { mutateAsync: updateDepot, isPending: isUpdating } = useUpdate();
  const { mutateAsync: deleteDepot, isPending: isDeleting } = useDelete();

  const rawDepots = useMemo(() => {
    if (!selectedRegion?.id) return [];
    const list = (depotData?.data as IDepot[]) || [];
    const scoped =
      viewScope === "depot" && assignedDepotId
        ? list.filter((d) => d.id === assignedDepotId)
        : list;
    return sortByLatestCreated(scoped);
  }, [depotData, selectedRegion?.id, viewScope, assignedDepotId]);

  const filteredDepots = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();
    if (!search) return rawDepots;
    return rawDepots.filter(
      (depot) =>
        depot.name.toLowerCase().includes(search) ||
        (depot.region_id && regionMap.get(depot.region_id)?.toLowerCase().includes(search))
    );
  }, [rawDepots, searchTerm, regionMap]);

  const {
    summaries: territorySummaries,
    isLoading: isTerritoryLoading,
    isError: isTerritoryError,
    refetch: refetchTerritory,
  } = useDepotTerritoryStats({
    organizationId: activeOrgId,
    regions,
    depots: filteredDepots,
    enabled: canUsePAS && viewMode === "map" && Boolean(activeOrgId),
  });

  const handleFilterToDepot = (summary: DepotTerritorySummary) => {
    const match = rawDepots.find((d) => d.id === summary.depotId);
    if (match) {
      setSelectedDepot(match);
    }
    setSearchTerm(summary.depotName);
    setViewMode("cards");
    notify.info(`Filtered to depot "${summary.depotName}"`);
  };

  const handleNavigateModule = (
    module: "routes" | "buses" | "stops" | "depots",
    summary: DepotTerritorySummary
  ) => {
    const regionMatch = regions.find((r) => r.id === summary.regionId);
    const depotMatch = rawDepots.find((d) => d.id === summary.depotId);
    if (regionMatch) setGlobalSelectedRegion(regionMatch);
    if (depotMatch) setSelectedDepot(depotMatch);
    navigate(`/home/${module}`);
  };

  // Handle Refresh
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        refetchDepots(),
        refetchRegions(),
        ...(viewMode === "map" ? [refetchTerritory()] : []),
      ]);
      notify.info("Depot list refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  // ----------------------------------------------------
  // Create Depot
  // ----------------------------------------------------
  const handleOpenCreate = () => {
    setCreateName("");
    setCreateNameError("");
    setCreateRegionError("");
    // Default to the currently selected region or first available
    const initialRegion = selectedRegion?.id || regions[0]?.id || "";
    setCreateRegionId(initialRegion);
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;

    let hasError = false;
    if (!createRegionId) {
      setCreateRegionError("Please select an assigned parent region.");
      hasError = true;
    }

    const trimmed = createName.trim();
    if (!trimmed) {
      setCreateNameError("Depot name is required.");
      hasError = true;
    } else if (trimmed.length < 2) {
      setCreateNameError("Depot name must be at least 2 characters.");
      hasError = true;
    }

    if (hasError) return;

    try {
      const isDuplicate = await checkDepotNameDuplicate(trimmed, createRegionId);
      if (isDuplicate) {
        setCreateNameError(`Depot "${trimmed}" already exists under this region.`);
        return;
      }

      await createDepot({
        name: trimmed,
        organization_id: activeOrgId,
        region_id: createRegionId,
      });

      notify.success("Depot created successfully", `"${trimmed}" is now configured.`);
      setIsCreateOpen(false);
      refetchDepots();
    } catch (err: any) {
      notify.error(err.message || "Failed to create depot");
    }
  };

  // ----------------------------------------------------
  // Edit Depot
  // ----------------------------------------------------
  const handleOpenEdit = (depot: IDepot) => {
    setEditingDepot(depot);
    setEditName(depot.name || "");
    setEditRegionId(depot.region_id || "");
    setEditNameError("");
    setEditRegionError("");
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDepot || !activeOrgId) return;

    let hasError = false;
    if (!editRegionId) {
      setEditRegionError("Please select an assigned parent region.");
      hasError = true;
    }

    const trimmed = editName.trim();
    if (!trimmed) {
      setEditNameError("Depot name is required.");
      hasError = true;
    } else if (trimmed.length < 2) {
      setEditNameError("Depot name must be at least 2 characters.");
      hasError = true;
    }

    if (hasError) return;

    try {
      const isDuplicate = await checkDepotNameDuplicate(
        trimmed,
        editRegionId,
        editingDepot.id
      );
      if (isDuplicate) {
        setEditNameError(`Depot "${trimmed}" already exists under this region.`);
        return;
      }

      await updateDepot({
        id: editingDepot.id,
        payload: {
          id: editingDepot.id,
          name: trimmed,
          organization_id: editingDepot.organization_id,
          region_id: editRegionId,
        },
      });

      notify.success("Depot updated successfully", `Saved changes for "${trimmed}".`);
      setEditingDepot(null);
      refetchDepots();
    } catch (err: any) {
      notify.error(err.message || "Failed to update depot");
    }
  };

  // ----------------------------------------------------
  // Delete Depot
  // ----------------------------------------------------
  const handlePromptDelete = async (depot: IDepot) => {
    setDeletingDepot(depot);
    setDeleteImpactMsg("");
    setIsLoadingImpact(true);
    try {
      const msg = await getDepotDeleteImpactMessage(depot.id);
      setDeleteImpactMsg(msg);
    } catch {
      setDeleteImpactMsg(
        "Deleting this depot will permanently delete all associated routes and stop configurations."
      );
    } finally {
      setIsLoadingImpact(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingDepot) return;

    try {
      await deleteDepot(deletingDepot.id);

      if (selectedDepot && selectedDepot.id === deletingDepot.id) {
        setSelectedDepot(null);
      }

      notify.success("Depot deleted successfully", `Removed "${deletingDepot.name}".`);
      setDeletingDepot(null);
      refetchDepots();
    } catch (err: any) {
      notify.error(err.message || "Failed to delete depot");
    }
  };

  const isLoading = isRegionsLoading || isDepotsLoading;

  return (
    <PageContainer>
      <PageHeader
        title="Depots"
        count={filteredDepots.length}
        description={`Manage operating terminals, fleet sheds, and division allocations for ${activeOrgName}.`}
        actions={
          <>
            {canExcelImport && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsImportOpen(true)}
                disabled={regions.length === 0 || !activeOrgId}
                title={
                  regions.length === 0
                    ? "Create at least one region first before importing depots"
                    : "Import Depots from Excel"
                }
              >
                <FileSpreadsheet data-icon="inline-start" />
                Import Excel
              </Button>
            )}
            {canManage && (
              <Button
                size="sm"
                onClick={handleOpenCreate}
                disabled={regions.length === 0}
                title={
                  regions.length === 0
                    ? "Create at least one region first before adding depots"
                    : "Create Depot"
                }
              >
                <Plus data-icon="inline-start" />
                Create Depot
              </Button>
            )}
            <Button
              variant="outline"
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
          </>
        }
      />

      {/* Action Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col items-stretch gap-2.5 sm:max-w-2xl sm:flex-row sm:items-center">
          <SearchInput
            containerClassName="flex-1 min-w-[200px]"
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search by depot or region name..."
          />

          {!isRegionOrDepotAdmin && regions.length > 0 && (
            <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
              <Label
                htmlFor="depot-region-filter"
                className="text-xs font-medium whitespace-nowrap text-muted-foreground"
              >
                Region
              </Label>
              <div className="w-full sm:w-[200px]">
                <Select
                  value={selectedRegion?.id ?? ""}
                  onValueChange={(val) => {
                    if (val) {
                      const match = regions.find((r) => r.id === val);
                      if (match) setDepotsPageRegion(match);
                    }
                  }}
                  items={regionItems}
                >
                  <SelectTrigger id="depot-region-filter" className="w-full">
                    <SelectValue placeholder="Select region...">
                      {(val: string | null) => {
                        if (!val) return null;
                        return regionMap.get(val) || val;
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {regions.map((reg) => (
                        <SelectItem key={reg.id} value={reg.id}>
                          {reg.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
        </div>

        {canUsePAS && (
          <ToggleGroup
            value={[viewMode]}
            onValueChange={(next) => {
              const mode = next[0] as "cards" | "map" | undefined;
              if (mode) setViewMode(mode);
            }}
            variant="outline"
            size="sm"
            spacing={0}
            aria-label="Depots layout mode"
          >
            <ToggleGroupItem value="cards" aria-label="Cards view" className="gap-1.5 px-2.5">
              <LayoutGrid className="size-3.5" />
              Cards
            </ToggleGroupItem>
            <ToggleGroupItem value="map" aria-label="Territory map view" className="gap-1.5 px-2.5">
              <MapIcon className="size-3.5" />
              Territory Map
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>

      {/* No Active Organization Selected */}
      {!activeOrgId ? (
        <EmptyState
          icon={<Building2 className="size-5 text-muted-foreground" />}
          title="No Organization Selected"
          description="Please choose an active organization from the top bar selector to manage its fleet depots."
        />
      ) : regions.length === 0 && !isRegionsLoading ? (
        <EmptyState
          icon={<Box className="size-5 text-warning" />}
          title="No Administrative Regions Found"
          description="Depots must belong to an administrative region. Please configure at least one region first."
          action={
            <Button render={<Link to="/home/regions" />} nativeButton={false} size="sm">
              <Plus data-icon="inline-start" />
              Configure Regions First
            </Button>
          }
        />
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i}>
              <CardHeader className="flex-row items-center gap-3">
                <Skeleton className="size-9 rounded-xl" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-2/3" />
              </CardContent>
              <CardFooter className="justify-end gap-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-7 w-16" />
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : isError ? (
        <ErrorState
          message="Failed to load depots. Please check your network connection."
          onRetry={handleRefresh}
          retryLabel="Try Again"
        />
      ) : filteredDepots.length === 0 ? (
        <EmptyState
          icon={<Warehouse className="size-5 text-muted-foreground" />}
          title="No depots found"
          description={
            searchTerm
              ? `No depots match "${searchTerm}" in ${selectedRegion?.name || "this region"}.`
              : `No operating depots have been configured for ${selectedRegion?.name || "this region"} yet.`
          }
          action={
            searchTerm ? (
              <Button variant="outline" size="sm" onClick={() => setSearchTerm("")}>
                Clear Search
              </Button>
            ) : canManage ? (
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus data-icon="inline-start" />
                Create Depot
              </Button>
            ) : undefined
          }
        />
      ) : canUsePAS && viewMode === "map" ? (
        <TerritoryCoverageMap
          summaries={territorySummaries}
          isLoading={isLoading || isTerritoryLoading}
          isError={isTerritoryError}
          onRetry={() => refetchTerritory()}
          activeRegionId={selectedRegion?.id ?? null}
          activeDepotId={selectedDepot?.id ?? null}
          onFilterDepot={handleFilterToDepot}
          onNavigateModule={handleNavigateModule}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredDepots.map((depot) => {
            const initials = depot.name.slice(0, 2).toUpperCase();
            const parentRegionName = regionMap.get(depot.region_id) || "Unassigned Region";

            return (
              <Card
                key={depot.id}
                variant="interactive"
                className="flex flex-col justify-between"
              >
                <div className="flex flex-col gap-3">
                  <CardHeader className="pb-0">
                    <div className="flex w-full min-w-0 items-center gap-2.5">
                      <Avatar className="size-9 shrink-0 rounded-xl after:rounded-xl">
                        <AvatarFallback className="rounded-xl border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <CardTitle
                          className="line-clamp-2 text-sm leading-snug break-words [overflow-wrap:anywhere]"
                          title={depot.name}
                        >
                          {depot.name}
                        </CardTitle>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-2">
                    <div className="flex items-center gap-1.5 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                      <Compass className="size-3.5 shrink-0 text-primary" />
                      <span
                        className="truncate font-medium text-foreground"
                        title={parentRegionName}
                      >
                        {parentRegionName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>Created {formatDate(depot.created_at)}</span>
                    </div>
                  </CardContent>
                </div>

                {canManage && (
                  <CardFooter className="justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenEdit(depot)}
                    >
                      <Pencil data-icon="inline-start" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePromptDelete(depot)}
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 data-icon="inline-start" />
                      Delete
                    </Button>
                  </CardFooter>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Depot Dialog */}
      <Dialog
        open={isCreateOpen}
        onOpenChange={(open, details?: { reason?: string }) => {
          if (!open) {
            if (details?.reason === "outside-press" || details?.reason === "outsidePress") {
              return;
            }
            setIsCreateOpen(false);
          }
        }}
        disablePointerDismissal={true}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Plus className="size-4" />
              </div>
              <div>
                <DialogTitle>Create Depot</DialogTitle>
                <DialogDescription>
                  Add an operational terminal facility to {activeOrgName}.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <Field data-invalid={!!createRegionError || undefined}>
              <FieldLabel htmlFor="create-depot-region">Assigned Region *</FieldLabel>
              <Select
                value={createRegionId}
                onValueChange={(val) => {
                  setCreateRegionId(val ?? "");
                  if (createRegionError) setCreateRegionError("");
                }}
                items={regionItems}
              >
                <SelectTrigger
                  id="create-depot-region"
                  aria-invalid={!!createRegionError}
                  className="w-full"
                >
                  <SelectValue placeholder="Select parent region...">
                    {(val: string | null) => {
                      if (!val) return null;
                      return regionMap.get(val) || val;
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {regions.map((reg) => (
                      <SelectItem key={reg.id} value={reg.id}>
                        {reg.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {createRegionError && <FieldError>{createRegionError}</FieldError>}
            </Field>

            <Field data-invalid={!!createNameError || undefined}>
              <FieldLabel htmlFor="create-depot-name">Depot Name *</FieldLabel>
              <Input
                id="create-depot-name"
                value={createName}
                onChange={(e) => {
                  setCreateName(e.target.value);
                  if (createNameError) setCreateNameError("");
                }}
                placeholder="e.g. Depot 28 - Hebbal"
                aria-invalid={!!createNameError}
                autoFocus
              />
              {createNameError && <FieldError>{createNameError}</FieldError>}
            </Field>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
                disabled={isCreating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Plus data-icon="inline-start" />
                    Create Depot
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Depot Dialog */}
      <Dialog
        open={Boolean(editingDepot)}
        onOpenChange={(open, details?: { reason?: string }) => {
          if (!open) {
            if (details?.reason === "outside-press" || details?.reason === "outsidePress") {
              return;
            }
            setEditingDepot(null);
          }
        }}
        disablePointerDismissal={true}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Pencil className="size-4" />
              </div>
              <div>
                <DialogTitle>Edit Depot</DialogTitle>
                <DialogDescription>
                  Update terminal name or reassign parent region.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {editingDepot && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <Field data-invalid={!!editRegionError || undefined}>
                <FieldLabel htmlFor="edit-depot-region">Assigned Region *</FieldLabel>
                <Select
                  value={editRegionId}
                  onValueChange={(val) => {
                    setEditRegionId(val ?? "");
                    if (editRegionError) setEditRegionError("");
                  }}
                  items={regionItems}
                >
                  <SelectTrigger
                    id="edit-depot-region"
                    aria-invalid={!!editRegionError}
                    className="w-full"
                  >
                    <SelectValue placeholder="Select parent region...">
                      {(val: string | null) => {
                        if (!val) return null;
                        return regionMap.get(val) || val;
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {regions.map((reg) => (
                        <SelectItem key={reg.id} value={reg.id}>
                          {reg.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {editRegionError && <FieldError>{editRegionError}</FieldError>}
              </Field>

              <Field data-invalid={!!editNameError || undefined}>
                <FieldLabel htmlFor="edit-depot-name">Depot Name *</FieldLabel>
                <Input
                  id="edit-depot-name"
                  value={editName}
                  onChange={(e) => {
                    setEditName(e.target.value);
                    if (editNameError) setEditNameError("");
                  }}
                  placeholder="e.g. Depot 28 - Hebbal"
                  aria-invalid={!!editNameError}
                  autoFocus
                />
                {editNameError && <FieldError>{editNameError}</FieldError>}
              </Field>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingDepot(null)}
                  disabled={isUpdating}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isUpdating}>
                  {isUpdating ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Saving...
                    </>
                  ) : (
                    "Save Changes"
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Depot Confirmation Dialog */}
      <ConfirmAlertDialog
        open={Boolean(deletingDepot)}
        onOpenChange={(open) => {
          if (!open) setDeletingDepot(null);
        }}
        tone="destructive"
        title="Delete Depot"
        description={
          isLoadingImpact ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <Spinner />
              Calculating deletion impact...
            </span>
          ) : (
            deleteImpactMsg ||
            "This action cannot be undone. All routes and stops allocated to this depot will be affected."
          )
        }
        confirmLabel="Delete Depot"
        loading={isDeleting}
        disabled={isLoadingImpact}
        onConfirm={handleDeleteConfirm}
      />

      {activeOrgId && (
        <ExcelImportDialog
          open={isImportOpen}
          onOpenChange={setIsImportOpen}
          entity="depots"
          title="Import Depots from Excel"
          description={`Batch create depots for ${activeOrgName} in a single atomic transaction.`}
          sampleRows={[
            {
              name: "Depot 28 - Hebbal",
              region_name: regions[0]?.name || "Central Region",
            },
          ]}
          validateRows={(headers, rawRows) =>
            validateDepotImportRows({
              headers,
              rawRows,
              organizationId: activeOrgId,
              regions,
              existingDepots: (filteredDepots || []).map((d) => ({
                name: d.name,
                region_id: d.region_id,
              })),
            })
          }
          onImportBatch={async (payloads) => {
            const { error } = await supabase.from("depots").insert(payloads);
            if (error) throw new Error(error.message);
            await refetchDepots();
            notify.success(`Imported ${payloads.length} depot(s)`);
          }}
        />
      )}
    </PageContainer>
  );
}

export default DepotsPage;
