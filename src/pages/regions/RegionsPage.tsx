import React, { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { cn } from "cn";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { regionCrud } from "@/features/regions/api/regionCrud";
import {
  checkRegionNameDuplicate,
  getRegionDeleteImpactMessage,
} from "@/features/regions/services/regionService";
import { useDepotTerritoryStats } from "@/features/depots/hooks/useDepotTerritoryStats";
import type { DepotTerritorySummary } from "@/features/depots/utils/depotTerritory";
import { formatDate, sortByLatestCreated } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import type { IDepot } from "@/shared/types/depot";
import type { IRegion } from "@/shared/types/region";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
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
import { validateRegionImportRows } from "@/shared/utils/excelImport";
import {
  Box,
  Building2,
  Calendar,
  Pencil,
  Trash2,
  Plus,
  RefreshCw,
  Warehouse,
  FileSpreadsheet,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
} from "lucide-react";

import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS, FEATURES } from "@/core/access/registry";

export function RegionsPage() {
  const navigate = useNavigate();
  const { user, isSuperAdmin, can, hasFeature, scopeOf } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const { selectedRegion, setSelectedRegion, setDepotsPageRegion } = useRegionStore();
  const { setSelectedDepot } = useDepotStore();

  const activeOrgId =
    selectedOrganization?.id || user?.organization_id || user?.organization?.id;
  const activeOrgName =
    selectedOrganization?.name || user?.organization?.name || "Organization";

  const canManage = can(PERMISSIONS.REGIONS_MANAGE);
  const canExcelImport = canManage && hasFeature(FEATURES.EXCEL_IMPORT);
  const canUsePAS = isSuperAdmin || hasFeature(FEATURES.PAS);
  const viewScope = scopeOf(PERMISSIONS.REGIONS_VIEW);
  const assignedRegionId = user?.region?.id || user?.region_id;

  // Search state
  const [searchTerm, setSearchTerm] = useState("");
  const [viewMode, setViewMode] = useState<"cards" | "map">("cards");
  const [mapRegionId, setMapRegionId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Dialog States
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createNameError, setCreateNameError] = useState("");

  const [editingRegion, setEditingRegion] = useState<IRegion | null>(null);
  const [editName, setEditName] = useState("");
  const [editNameError, setEditNameError] = useState("");

  const [deletingRegion, setDeletingRegion] = useState<IRegion | null>(null);
  const [deleteImpactMsg, setDeleteImpactMsg] = useState("");
  const [isLoadingImpact, setIsLoadingImpact] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // CRUD API Hooks
  const { useList, useCreate, useUpdate, useDelete } = regionCrud;

  const {
    data: regionsData,
    isLoading: isRegionsLoading,
    isError,
    refetch: refetchRegions,
  } = useList({
    filters: { organization_id: activeOrgId || "" },
    orderBy: { column: "created_at", ascending: false },
    skip: !activeOrgId,
  });

  const { mutateAsync: createRegion, isPending: isCreating } = useCreate();
  const { mutateAsync: updateRegion, isPending: isUpdating } = useUpdate();
  const { mutateAsync: deleteRegion, isPending: isDeleting } = useDelete();

  // Query Depots to calculate live depot count per region and power Territory Map
  const { data: depotsData, refetch: refetchDepots } = useQuery({
    queryKey: ["regions-depots-count", activeOrgId],
    queryFn: async () => {
      if (!activeOrgId) return [] as IDepot[];
      const { data, error } = await supabase
        .from("depots")
        .select("id, name, region_id, organization_id, created_at")
        .eq("organization_id", activeOrgId);
      if (error) {
        console.warn("Failed to fetch depots count for regions:", error);
        return [] as IDepot[];
      }
      return (data || []) as IDepot[];
    },
    enabled: !!activeOrgId,
  });

  const depotsByRegion = useMemo(() => {
    const map = new Map<string, number>();
    (depotsData || []).forEach((d) => {
      if (d.region_id) {
        map.set(d.region_id, (map.get(d.region_id) || 0) + 1);
      }
    });
    return map;
  }, [depotsData]);

  // Sorted and filtered regions (respects region-level read scope)
  const rawRegions = useMemo(() => {
    const list = (regionsData?.data as IRegion[]) || [];
    const scoped =
      viewScope === "region" && assignedRegionId
        ? list.filter((r) => r.id === assignedRegionId)
        : list;
    return sortByLatestCreated(scoped);
  }, [regionsData, viewScope, assignedRegionId]);

  const filteredRegions = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();
    if (!search) return rawRegions;
    return rawRegions.filter((r) => r.name?.toLowerCase().includes(search));
  }, [rawRegions, searchTerm]);

  const mapDepots = useMemo(() => {
    const allowedRegionIds = new Set(filteredRegions.map((r) => r.id));
    return (depotsData || []).filter((d) => allowedRegionIds.has(d.region_id));
  }, [depotsData, filteredRegions]);

  const {
    summaries: territorySummaries,
    isLoading: isTerritoryLoading,
    isError: isTerritoryError,
    refetch: refetchTerritory,
  } = useDepotTerritoryStats({
    organizationId: activeOrgId,
    regions: rawRegions,
    depots: mapDepots,
    enabled: canUsePAS && viewMode === "map" && Boolean(activeOrgId),
  });

  const handleNavigateFromDepotPin = (
    module: "routes" | "buses" | "stops" | "depots",
    summary: DepotTerritorySummary
  ) => {
    const regionMatch = rawRegions.find((r) => r.id === summary.regionId);
    const depotMatch = (depotsData || []).find((d) => d.id === summary.depotId);
    if (regionMatch) {
      setSelectedRegion(regionMatch);
      setDepotsPageRegion(regionMatch);
    }
    if (depotMatch) setSelectedDepot(depotMatch);
    navigate(`/home/${module}`);
  };

  // Handle Refresh
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        refetchRegions(),
        refetchDepots(),
        ...(viewMode === "map" ? [refetchTerritory()] : []),
      ]);
      notify.info("Region list refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  // ----------------------------------------------------
  // Create Region
  // ----------------------------------------------------
  const handleOpenCreate = () => {
    setCreateName("");
    setCreateNameError("");
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) {
      notify.error("No active organization selected");
      return;
    }

    const trimmed = createName.trim();
    if (!trimmed) {
      setCreateNameError("Region name is required.");
      return;
    }
    if (trimmed.length < 2) {
      setCreateNameError("Region name must be at least 2 characters.");
      return;
    }

    try {
      const isDuplicate = await checkRegionNameDuplicate(trimmed, activeOrgId);
      if (isDuplicate) {
        setCreateNameError(`Region "${trimmed}" already exists in this organization.`);
        return;
      }

      await createRegion({
        name: trimmed,
        organization_id: activeOrgId,
      });

      notify.success("Region created successfully", `"${trimmed}" is now available.`);
      setIsCreateOpen(false);
      refetchRegions();
    } catch (err: any) {
      notify.error(err.message || "Failed to create region");
    }
  };

  // ----------------------------------------------------
  // Edit Region
  // ----------------------------------------------------
  const handleOpenEdit = (region: IRegion) => {
    setEditingRegion(region);
    setEditName(region.name || "");
    setEditNameError("");
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRegion || !activeOrgId) return;

    const trimmed = editName.trim();
    if (!trimmed) {
      setEditNameError("Region name is required.");
      return;
    }
    if (trimmed.length < 2) {
      setEditNameError("Region name must be at least 2 characters.");
      return;
    }

    try {
      const isDuplicate = await checkRegionNameDuplicate(
        trimmed,
        activeOrgId,
        editingRegion.id
      );
      if (isDuplicate) {
        setEditNameError(`Region "${trimmed}" already exists in this organization.`);
        return;
      }

      await updateRegion({
        id: editingRegion.id,
        payload: {
          id: editingRegion.id,
          name: trimmed,
          organization_id: editingRegion.organization_id,
        },
      });

      notify.success("Region updated successfully", `Renamed to "${trimmed}".`);
      setEditingRegion(null);
      refetchRegions();
    } catch (err: any) {
      notify.error(err.message || "Failed to update region");
    }
  };

  // ----------------------------------------------------
  // Delete Region
  // ----------------------------------------------------
  const handlePromptDelete = async (region: IRegion) => {
    setDeletingRegion(region);
    setDeleteImpactMsg("");
    setIsLoadingImpact(true);
    try {
      const msg = await getRegionDeleteImpactMessage(region.id);
      setDeleteImpactMsg(msg);
    } catch {
      setDeleteImpactMsg(
        "Deleting this region will permanently delete all child depots, routes, and stops."
      );
    } finally {
      setIsLoadingImpact(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingRegion) return;

    try {
      await deleteRegion(deletingRegion.id);

      if (selectedRegion && selectedRegion.id === deletingRegion.id) {
        setSelectedRegion(null);
      }

      notify.success("Region deleted successfully", `Removed "${deletingRegion.name}".`);
      setDeletingRegion(null);
      refetchRegions();
      refetchDepots();
    } catch (err: any) {
      notify.error(err.message || "Failed to delete region");
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Regions"
        count={filteredRegions.length}
        description={`Manage administrative territories and operating divisions for ${activeOrgName}.`}
        actions={
          <>
            {canExcelImport && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsImportOpen(true)}
                disabled={!activeOrgId}
              >
                <FileSpreadsheet data-icon="inline-start" />
                Import Excel
              </Button>
            )}
            {canManage && (
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus data-icon="inline-start" />
                Create Region
              </Button>
            )}
            <Button
              variant="soft"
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
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <SearchInput
            containerClassName="max-w-md flex-1 min-w-[200px]"
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search regions by name..."
          />
          {viewMode === "map" && mapRegionId && (
            <Badge variant="brand" className="gap-1.5">
              Region filter active
              <button
                type="button"
                className="underline hover:no-underline"
                onClick={() => setMapRegionId(null)}
              >
                Show all
              </button>
            </Badge>
          )}
        </div>

        {canUsePAS && (
          <ToggleGroup
            value={[viewMode]}
            onValueChange={(next) => {
              const mode = next[0] as "cards" | "map" | undefined;
              if (mode) {
                setViewMode(mode);
                if (mode === "cards") setMapRegionId(null);
              }
            }}
            variant="outline"
            size="sm"
            spacing={0}
            aria-label="Regions layout mode"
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
          description="Please choose an active organization from the top bar selector to manage its administrative regions."
        />
      ) : isRegionsLoading ? (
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
              <CardContent>
                <Skeleton className="h-4 w-1/2" />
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
          message="Failed to load regions. Please check your network connection."
          onRetry={handleRefresh}
          retryLabel="Try Again"
        />
      ) : filteredRegions.length === 0 ? (
        <EmptyState
          icon={<Box className="size-5 text-muted-foreground" />}
          title="No regions found"
          description={
            searchTerm
              ? `No regions match "${searchTerm}".`
              : "No administrative divisions have been configured for this organization yet."
          }
          action={
            searchTerm ? (
              <Button variant="outline" size="sm" onClick={() => setSearchTerm("")}>
                Clear Search
              </Button>
            ) : canManage ? (
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus data-icon="inline-start" />
                Create First Region
              </Button>
            ) : undefined
          }
        />
      ) : canUsePAS && viewMode === "map" ? (
        <TerritoryCoverageMap
          summaries={territorySummaries}
          isLoading={isRegionsLoading || isTerritoryLoading}
          isError={isTerritoryError}
          onRetry={() => refetchTerritory()}
          activeRegionId={mapRegionId}
          onFilterDepot={(summary) => handleNavigateFromDepotPin("depots", summary)}
          onNavigateModule={handleNavigateFromDepotPin}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredRegions.map((region) => {
            const initials = region.name.slice(0, 2).toUpperCase();
            const depotCount = depotsByRegion.get(region.id) || 0;

            return (
              <Card
                key={region.id}
                variant="interactive"
                className="flex flex-col justify-between"
              >
                <div className="flex flex-col gap-3">
                  <CardHeader className="pb-0">
                    <div className="flex w-full min-w-0 items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar className="size-9 shrink-0 rounded-xl after:rounded-xl">
                          <AvatarFallback className="rounded-xl border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <CardTitle
                            className="line-clamp-2 text-sm leading-snug break-words [overflow-wrap:anywhere]"
                            title={region.name}
                          >
                            {region.name}
                          </CardTitle>
                        </div>
                      </div>

                      <Badge variant="brand" className="shrink-0 tabular-nums">
                        <Warehouse data-icon="inline-start" />
                        {depotCount} Depots
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent>
                    <div className="flex items-center gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>Created {formatDate(region.created_at)}</span>
                    </div>
                  </CardContent>
                </div>

                  {(canUsePAS || canManage) && (
                    <CardFooter className={canUsePAS ? "justify-between gap-2" : "justify-end gap-2"}>
                      {canUsePAS && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setMapRegionId(region.id);
                            setViewMode("map");
                          }}
                        >
                          <MapPin data-icon="inline-start" />
                          Map
                        </Button>
                      )}
                      {canManage && (
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEdit(region)}
                          >
                            <Pencil data-icon="inline-start" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handlePromptDelete(region)}
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 data-icon="inline-start" />
                            Delete
                          </Button>
                        </div>
                      )}
                    </CardFooter>
                  )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Region Dialog */}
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
                <DialogTitle>Create Region</DialogTitle>
                <DialogDescription>
                  Add an administrative division to {activeOrgName}.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <Field data-invalid={!!createNameError || undefined}>
              <FieldLabel htmlFor="create-region-name">Region Name *</FieldLabel>
              <Input
                id="create-region-name"
                value={createName}
                onChange={(e) => {
                  setCreateName(e.target.value);
                  if (createNameError) setCreateNameError("");
                }}
                placeholder="e.g. Bangalore Central Division"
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
                    Create Region
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Region Dialog */}
      <Dialog
        open={Boolean(editingRegion)}
        onOpenChange={(open, details?: { reason?: string }) => {
          if (!open) {
            if (details?.reason === "outside-press" || details?.reason === "outsidePress") {
              return;
            }
            setEditingRegion(null);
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
                <DialogTitle>Edit Region</DialogTitle>
                <DialogDescription>
                  Update administrative division parameters.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {editingRegion && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <Field data-invalid={!!editNameError || undefined}>
                <FieldLabel htmlFor="edit-region-name">Region Name *</FieldLabel>
                <Input
                  id="edit-region-name"
                  value={editName}
                  onChange={(e) => {
                    setEditName(e.target.value);
                    if (editNameError) setEditNameError("");
                  }}
                  placeholder="e.g. Bangalore Central Division"
                  aria-invalid={!!editNameError}
                  autoFocus
                />
                {editNameError && <FieldError>{editNameError}</FieldError>}
              </Field>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingRegion(null)}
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

      {/* Delete Region Confirmation Dialog */}
      <ConfirmAlertDialog
        open={Boolean(deletingRegion)}
        onOpenChange={(open) => {
          if (!open) setDeletingRegion(null);
        }}
        tone="destructive"
        title="Delete Region"
        description={
          isLoadingImpact ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <Spinner />
              Calculating deletion impact...
            </span>
          ) : (
            deleteImpactMsg ||
            "This action cannot be undone. All child depots, routes, and stops associated with this region will be detached or deleted."
          )
        }
        confirmLabel="Delete Region"
        loading={isDeleting}
        disabled={isLoadingImpact}
        onConfirm={handleDeleteConfirm}
      />

      {activeOrgId && (
        <ExcelImportDialog
          open={isImportOpen}
          onOpenChange={setIsImportOpen}
          entity="regions"
          title="Import Regions from Excel"
          description={`Batch create administrative regions for ${activeOrgName} in a single atomic transaction.`}
          sampleRows={[
            { name: "Bangalore Central" },
            { name: "Mysore Division" },
          ]}
          validateRows={(headers, rawRows) =>
            validateRegionImportRows({
              headers,
              rawRows,
              organizationId: activeOrgId,
              existingNames: ((regionsData?.data || []) as IRegion[]).map(
                (r) => r.name
              ),
            })
          }
          onImportBatch={async (payloads) => {
            const { error } = await supabase.from("regions").insert(payloads);
            if (error) throw new Error(error.message);
            await refetchRegions();
            notify.success(`Imported ${payloads.length} region(s)`);
          }}
        />
      )}
    </PageContainer>
  );
}

export default RegionsPage;

