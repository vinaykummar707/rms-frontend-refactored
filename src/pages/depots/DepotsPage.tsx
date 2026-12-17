import React, { useState, useMemo, useEffect, useCallback } from "react";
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { ExcelImportDialog } from "@/components/common/ExcelImportDialog";
import { TerritoryCoverageMap } from "@/components/common/TerritoryCoverageMap";
import { useDepotTerritoryStats } from "@/features/depots/hooks/useDepotTerritoryStats";
import type { DepotTerritorySummary } from "@/features/depots/utils/depotTerritory";
import { validateDepotImportRows } from "@/shared/utils/excelImport";
import { supabase } from "@/integrations/supabase/client";
import {
  MasterDetailLayout,
  MasterListPanel,
  MasterListItem,
  DetailWorkspacePanel,
  DetailFormFooter,
  DetailSection,
  DetailFieldGrid,
  DetailFieldRow,
  DetailMetricGrid,
  DetailLinkTile,
  useMasterDetailState,
} from "@/components/master-detail";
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
  Map as MapIcon,
  Bus,
  MapPin,
  Route as RouteIcon,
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

  const [searchTerm, setSearchTerm] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // In-panel Form States
  const [formRegionId, setFormRegionId] = useState("");
  const [formName, setFormName] = useState("");
  const [formNameError, setFormNameError] = useState("");
  const [formRegionError, setFormRegionError] = useState("");

  // Destructive & Import Dialogs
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

  const getId = useCallback((d: IDepot) => d.id, []);
  const workspace = useMasterDetailState({
    items: filteredDepots,
    getId,
  });

  const activeDepot = workspace.selectedItem;

  const formSyncKey = `${workspace.mode}:${activeDepot?.id ?? ""}`;
  const [prevFormSyncKey, setPrevFormSyncKey] = useState(formSyncKey);
  if (formSyncKey !== prevFormSyncKey) {
    setPrevFormSyncKey(formSyncKey);
    if (workspace.mode === "create") {
      setFormName("");
      setFormRegionId(selectedRegion?.id || regions[0]?.id || "");
      setFormNameError("");
      setFormRegionError("");
    } else if (workspace.mode === "edit" && activeDepot) {
      setFormName(activeDepot.name || "");
      setFormRegionId(activeDepot.region_id || "");
      setFormNameError("");
      setFormRegionError("");
    }
  }

  useEffect(() => {
    if (workspace.mode === "create") {
      workspace.setIsDirty(formName.trim().length > 0);
    } else if (workspace.mode === "edit" && activeDepot) {
      workspace.setIsDirty(
        formName !== (activeDepot.name || "") ||
          formRegionId !== (activeDepot.region_id || "")
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.mode, activeDepot, formName, formRegionId]);

  const {
    summaries: territorySummaries,
    isLoading: isTerritoryLoading,
    isError: isTerritoryError,
    refetch: refetchTerritory,
  } = useDepotTerritoryStats({
    organizationId: activeOrgId,
    regions,
    depots: activeDepot ? [activeDepot] : [],
    enabled:
      canUsePAS &&
      workspace.mode === "view" &&
      Boolean(activeOrgId) &&
      Boolean(activeDepot),
  });

  const handleNavigateModule = (
    module: "routes" | "buses" | "stops" | "depots",
    depot: IDepot
  ) => {
    const regionMatch = regions.find((r) => r.id === depot.region_id);
    if (regionMatch) setGlobalSelectedRegion(regionMatch);
    setSelectedDepot(depot);
    navigate(`/home/${module}`);
  };

  const handleNavigateFromMap = (
    module: "routes" | "buses" | "stops" | "depots",
    summary: DepotTerritorySummary
  ) => {
    const regionMatch = regions.find((r) => r.id === summary.regionId);
    const depotMatch = rawDepots.find((d) => d.id === summary.depotId);
    if (regionMatch) setGlobalSelectedRegion(regionMatch);
    if (depotMatch) setSelectedDepot(depotMatch);
    navigate(`/home/${module}`);
  };

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        refetchDepots(),
        refetchRegions(),
        ...(canUsePAS && activeDepot ? [refetchTerritory()] : []),
      ]);
      notify.info("Depot list refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;

    let hasError = false;
    if (!formRegionId) {
      setFormRegionError("Please select an assigned parent region.");
      hasError = true;
    }

    const trimmed = formName.trim();
    if (!trimmed) {
      setFormNameError("Depot name is required.");
      hasError = true;
    } else if (trimmed.length < 2) {
      setFormNameError("Depot name must be at least 2 characters.");
      hasError = true;
    }

    if (hasError) return;

    try {
      if (workspace.mode === "create") {
        const isDuplicate = await checkDepotNameDuplicate(trimmed, formRegionId);
        if (isDuplicate) {
          setFormNameError(`Depot "${trimmed}" already exists under this region.`);
          return;
        }
        const created = await createDepot({
          name: trimmed,
          organization_id: activeOrgId,
          region_id: formRegionId,
        });
        notify.success("Depot created successfully", `"${trimmed}" is now configured.`);
        workspace.completeSave((created as IDepot)?.id);
        refetchDepots();
      } else if (workspace.mode === "edit" && activeDepot) {
        const isDuplicate = await checkDepotNameDuplicate(
          trimmed,
          formRegionId,
          activeDepot.id
        );
        if (isDuplicate) {
          setFormNameError(`Depot "${trimmed}" already exists under this region.`);
          return;
        }
        await updateDepot({
          id: activeDepot.id,
          payload: {
            id: activeDepot.id,
            name: trimmed,
            organization_id: activeDepot.organization_id,
            region_id: formRegionId,
          },
        });
        notify.success("Depot updated successfully", `Saved changes for "${trimmed}".`);
        workspace.completeSave(activeDepot.id);
        refetchDepots();
      }
    } catch (err: any) {
      notify.error(
        err?.message ||
          (workspace.mode === "create"
            ? "Failed to create depot"
            : "Failed to update depot")
      );
    }
  };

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
      const deletedId = deletingDepot.id;
      await deleteDepot(deletedId);

      if (selectedDepot && selectedDepot.id === deletedId) {
        setSelectedDepot(null);
      }

      notify.success("Depot deleted successfully", `Removed "${deletingDepot.name}".`);
      setDeletingDepot(null);
      if (workspace.selectedId === deletedId) {
        workspace.setSelectedId(null);
      }
      refetchDepots();
    } catch (err: any) {
      notify.error(err.message || "Failed to delete depot");
    }
  };

  if (!activeOrgId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Building2 className="size-5 text-muted-foreground" />}
            title="No Organization Selected"
            description="Please choose an active organization from the top bar selector to manage its fleet depots."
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
            description="Depots must belong to an administrative region. Please configure at least one region first."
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

  const isLoading = isRegionsLoading || isDepotsLoading;

  const masterPanel = (
    <MasterListPanel
      title="Depots"
      icon={<Warehouse />}
      count={filteredDepots.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search by depot or region name..."
      filters={
        !isRegionOrDepotAdmin && regions.length > 0 ? (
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
            <SelectTrigger aria-label="Filter by region" className="w-full">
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
        ) : undefined
      }
      headerActions={
        <>
          {canExcelImport && (
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => setIsImportOpen(true)}
              disabled={regions.length === 0}
              aria-label="Import depots from Excel"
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
            aria-label="Refresh depots"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && (
            <Button
              size="sm"
              onClick={workspace.startCreate}
              disabled={regions.length === 0}
            >
              <Plus data-icon="inline-start" />
              Create
            </Button>
          )}
        </>
      }
      isLoading={isLoading}
      isError={isError}
      errorDescription="Failed to load depots. Please check your network connection."
      onRetry={handleRefresh}
      isEmpty={filteredDepots.length === 0}
      emptyIcon={<Warehouse className="size-5 text-muted-foreground" />}
      emptyTitle="No depots found"
      emptyDescription={
        searchTerm
          ? `No depots match "${searchTerm}" in ${selectedRegion?.name || "this region"}.`
          : `No operating depots have been configured for ${selectedRegion?.name || "this region"} yet.`
      }
      emptyAction={
        searchTerm ? (
          <Button variant="neutral" size="sm" onClick={() => setSearchTerm("")}>
            Clear Search
          </Button>
        ) : canManage ? (
          <Button size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Create Depot
          </Button>
        ) : undefined
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {filteredDepots.map((depot) => {
        const initials = depot.name.slice(0, 2).toUpperCase();
        const parentRegionName = regionMap.get(depot.region_id) || "Unassigned Region";
        return (
          <MasterListItem
            key={depot.id}
            selected={workspace.mode !== "create" && workspace.selectedId === depot.id}
            onSelect={() => workspace.selectItem(depot.id)}
            leading={
              <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                <AvatarFallback className="rounded-lg border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
            }
            title={depot.name}
            subtitle={parentRegionName}
            meta={<span>Created {formatDate(depot.created_at)}</span>}
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel =
    workspace.mode === "create" || workspace.mode === "edit" ? (
      <DetailWorkspacePanel
        mode={workspace.mode}
        icon={workspace.mode === "create" ? <Plus /> : <Pencil />}
        title={
          workspace.mode === "create"
            ? "Create Depot"
            : `Edit ${activeDepot?.name || "Depot"}`
        }
        subtitle={
          workspace.mode === "create"
            ? `Add an operational terminal facility to ${activeOrgName}.`
            : "Update terminal name or reassign parent region."
        }
        footer={
          <DetailFormFooter
            formId="depot-workspace-form"
            onCancel={workspace.cancelForm}
            submitLabel={workspace.mode === "create" ? "Create Depot" : "Save Changes"}
            submittingLabel={workspace.mode === "create" ? "Creating..." : "Saving..."}
            isSubmitting={isCreating || isUpdating}
            isDirty={workspace.isDirty}
          />
        }
      >
        <form id="depot-workspace-form" onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          <DetailSection
            title="Depot Configuration"
            description="Assign parent region and terminal name."
            icon={<Warehouse />}
          >
            <FieldGroup>
              <Field data-invalid={!!formRegionError || undefined}>
                <FieldLabel htmlFor="depot-region-field">Assigned Region *</FieldLabel>
                <Select
                  value={formRegionId}
                  onValueChange={(val) => {
                    setFormRegionId(val ?? "");
                    if (formRegionError) setFormRegionError("");
                  }}
                  items={regionItems}
                >
                  <SelectTrigger
                    id="depot-region-field"
                    aria-invalid={!!formRegionError}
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
                {formRegionError && <FieldError>{formRegionError}</FieldError>}
              </Field>

              <Field data-invalid={!!formNameError || undefined}>
                <FieldLabel htmlFor="depot-name-field">Depot Name *</FieldLabel>
                <Input
                  id="depot-name-field"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formNameError) setFormNameError("");
                  }}
                  placeholder="e.g. Depot 28 - Hebbal"
                  aria-invalid={!!formNameError}
                  autoFocus
                />
                {formNameError && <FieldError>{formNameError}</FieldError>}
              </Field>
            </FieldGroup>
          </DetailSection>
        </form>
      </DetailWorkspacePanel>
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!activeDepot}
        emptyIcon={<Warehouse className="size-5 text-muted-foreground" />}
        emptyTitle="Select a depot"
        emptyDescription="Choose an operating depot from the left list to inspect its details, jump to depot resources, or review coverage."
        emptyAction={
          canManage ? (
            <Button size="sm" onClick={workspace.startCreate}>
              <Plus data-icon="inline-start" />
              Create Depot
            </Button>
          ) : undefined
        }
        icon={<Warehouse />}
        title={activeDepot?.name}
        subtitle={
          activeDepot
            ? `${regionMap.get(activeDepot.region_id) || "Unassigned Region"} · ${activeOrgName}`
            : undefined
        }
        actions={
          activeDepot &&
          canManage && (
            <>
              <Button
                variant="neutral"
                size="sm"
                onClick={() => workspace.startEdit(activeDepot.id)}
              >
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => handlePromptDelete(activeDepot)}
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </>
          )
        }
      >
        {activeDepot && (
          <>
            <DetailMetricGrid
              items={[
                {
                  label: "Parent Region",
                  value: regionMap.get(activeDepot.region_id) || "Unassigned",
                  caption: "Administrative division",
                  icon: <Compass />,
                  tone: "brand",
                },
                {
                  label: "Organization",
                  value: activeOrgName,
                  caption: "Operating agency",
                  icon: <Building2 />,
                  tone: "info",
                },
                {
                  label: "Established",
                  value: formatDate(activeDepot.created_at),
                  caption: "Depot created on",
                  icon: <Calendar />,
                  tone: "success",
                },
              ]}
            />

            <DetailSection
              title="Depot Overview"
              description="Terminal assignment and hierarchy metadata."
              icon={<Warehouse />}
              tone="brand"
            >
              <DetailFieldGrid columns={3}>
                <DetailFieldRow
                  label="Depot Name"
                  value={activeDepot.name}
                  icon={<Warehouse />}
                  tone="brand"
                />
                <DetailFieldRow
                  label="Parent Region"
                  value={regionMap.get(activeDepot.region_id) || "Unassigned Region"}
                  icon={<Compass />}
                  tone="info"
                />
                <DetailFieldRow
                  label="Created On"
                  value={formatDate(activeDepot.created_at)}
                  icon={<Calendar />}
                />
              </DetailFieldGrid>
            </DetailSection>

            <DetailSection
              title="Depot Operations"
              description="Quickly jump to routes, buses, or stops scoped to this depot."
              icon={<Compass />}
              tone="info"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DetailLinkTile
                  title="Depot Routes"
                  description="V1/V2 routes & display boards"
                  icon={<RouteIcon />}
                  tone="brand"
                  onClick={() => handleNavigateModule("routes", activeDepot)}
                />
                <DetailLinkTile
                  title="Bus Fleet"
                  description="Vehicles, Wi-Fi & IP cameras"
                  icon={<Bus />}
                  tone="info"
                  onClick={() => handleNavigateModule("buses", activeDepot)}
                />
                <DetailLinkTile
                  title="Bus Stops"
                  description="GPS waypoints & PAS audio"
                  icon={<MapPin />}
                  tone="success"
                  onClick={() => handleNavigateModule("stops", activeDepot)}
                />
              </div>
            </DetailSection>

            {canUsePAS && (
              <DetailSection
                title="Depot Territory Coverage"
                description="Geographic stop distribution and coverage radius for this depot."
                icon={<MapIcon />}
                tone="success"
                contentClassName="p-0"
              >
                <TerritoryCoverageMap
                  summaries={territorySummaries}
                  isLoading={isTerritoryLoading}
                  isError={isTerritoryError}
                  onRetry={() => refetchTerritory()}
                  activeRegionId={activeDepot.region_id}
                  activeDepotId={activeDepot.id}
                  onFilterDepot={() => {}}
                  onNavigateModule={handleNavigateFromMap}
                />
              </DetailSection>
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
    </>
  );
}

export default DepotsPage;
