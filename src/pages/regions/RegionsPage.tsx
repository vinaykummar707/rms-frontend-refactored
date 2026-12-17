import React, { useState, useMemo, useCallback, useEffect } from "react";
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
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { EmptyState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { ExcelImportDialog } from "@/components/common/ExcelImportDialog";
import { TerritoryCoverageMap } from "@/components/common/TerritoryCoverageMap";
import { validateRegionImportRows } from "@/shared/utils/excelImport";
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
  Box,
  Building2,
  Calendar,
  Pencil,
  Trash2,
  Plus,
  RefreshCw,
  Warehouse,
  FileSpreadsheet,
  Map as MapIcon,
  ArrowUpRight,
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

  const [searchTerm, setSearchTerm] = useState("");
  const [showAllTerritoryMap, setShowAllTerritoryMap] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // In-panel Form States
  const [formName, setFormName] = useState("");
  const [formNameError, setFormNameError] = useState("");

  // Destructive & Import Dialogs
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

  // Query Depots for depot breakdown & Territory Map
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

  const depotsByRegionList = useMemo(() => {
    const map = new Map<string, IDepot[]>();
    (depotsData || []).forEach((d) => {
      if (d.region_id) {
        const list = map.get(d.region_id) || [];
        list.push(d);
        map.set(d.region_id, list);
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

  const getId = useCallback((r: IRegion) => r.id, []);
  const workspace = useMasterDetailState({
    items: filteredRegions,
    getId,
  });

  const activeRegion = workspace.selectedItem;

  const formSyncKey = `${workspace.mode}:${activeRegion?.id ?? ""}`;
  const [prevFormSyncKey, setPrevFormSyncKey] = useState(formSyncKey);
  if (formSyncKey !== prevFormSyncKey) {
    setPrevFormSyncKey(formSyncKey);
    if (workspace.mode === "create") {
      setFormName("");
      setFormNameError("");
    } else if (workspace.mode === "edit" && activeRegion) {
      setFormName(activeRegion.name || "");
      setFormNameError("");
    }
  }

  useEffect(() => {
    if (workspace.mode === "create") {
      workspace.setIsDirty(formName.trim().length > 0);
    } else if (workspace.mode === "edit" && activeRegion) {
      workspace.setIsDirty(formName !== (activeRegion.name || ""));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.mode, activeRegion, formName]);

  const selectedRegionDepots = useMemo(() => {
    if (!activeRegion) return [];
    return depotsByRegionList.get(activeRegion.id) || [];
  }, [activeRegion, depotsByRegionList]);

  const mapDepots = useMemo(() => {
    if (showAllTerritoryMap) {
      const allowedRegionIds = new Set(filteredRegions.map((r) => r.id));
      return (depotsData || []).filter((d) => allowedRegionIds.has(d.region_id));
    }
    return selectedRegionDepots;
  }, [showAllTerritoryMap, depotsData, filteredRegions, selectedRegionDepots]);

  const {
    summaries: territorySummaries,
    isLoading: isTerritoryLoading,
    isError: isTerritoryError,
    refetch: refetchTerritory,
  } = useDepotTerritoryStats({
    organizationId: activeOrgId,
    regions: rawRegions,
    depots: mapDepots,
    enabled:
      canUsePAS &&
      Boolean(activeOrgId) &&
      (showAllTerritoryMap || (workspace.mode === "view" && Boolean(activeRegion))),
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

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        refetchRegions(),
        refetchDepots(),
        ...(canUsePAS ? [refetchTerritory()] : []),
      ]);
      notify.info("Region list refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) {
      notify.error("No active organization selected");
      return;
    }

    const trimmed = formName.trim();
    if (!trimmed) {
      setFormNameError("Region name is required.");
      return;
    }
    if (trimmed.length < 2) {
      setFormNameError("Region name must be at least 2 characters.");
      return;
    }

    try {
      if (workspace.mode === "create") {
        const isDuplicate = await checkRegionNameDuplicate(trimmed, activeOrgId);
        if (isDuplicate) {
          setFormNameError(
            `Region "${trimmed}" already exists in this organization.`
          );
          return;
        }
        const created = await createRegion({
          name: trimmed,
          organization_id: activeOrgId,
        });
        notify.success("Region created successfully", `"${trimmed}" is now available.`);
        workspace.completeSave((created as IRegion)?.id);
        refetchRegions();
      } else if (workspace.mode === "edit" && activeRegion) {
        const isDuplicate = await checkRegionNameDuplicate(
          trimmed,
          activeOrgId,
          activeRegion.id
        );
        if (isDuplicate) {
          setFormNameError(
            `Region "${trimmed}" already exists in this organization.`
          );
          return;
        }
        await updateRegion({
          id: activeRegion.id,
          payload: {
            id: activeRegion.id,
            name: trimmed,
            organization_id: activeRegion.organization_id,
          },
        });
        notify.success("Region updated successfully", `Renamed to "${trimmed}".`);
        workspace.completeSave(activeRegion.id);
        refetchRegions();
      }
    } catch (err: any) {
      notify.error(
        err?.message ||
          (workspace.mode === "create"
            ? "Failed to create region"
            : "Failed to update region")
      );
    }
  };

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
      const deletedId = deletingRegion.id;
      await deleteRegion(deletedId);

      if (selectedRegion && selectedRegion.id === deletedId) {
        setSelectedRegion(null);
      }

      notify.success("Region deleted successfully", `Removed "${deletingRegion.name}".`);
      setDeletingRegion(null);
      if (workspace.selectedId === deletedId) {
        workspace.setSelectedId(null);
      }
      refetchRegions();
      refetchDepots();
    } catch (err: any) {
      notify.error(err.message || "Failed to delete region");
    }
  };

  if (!activeOrgId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Building2 className="size-5 text-muted-foreground" />}
            title="No Organization Selected"
            description="Please choose an active organization from the top bar selector to manage its administrative regions."
          />
        </div>
      </div>
    );
  }

  const masterPanel = (
    <MasterListPanel
      title="Regions"
      icon={<Box />}
      count={filteredRegions.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search regions by name..."
      headerActions={
        <>
          {canUsePAS && (
            <Button
              variant={showAllTerritoryMap ? "primary" : "secondary"}
              size="icon-sm"
              onClick={() => setShowAllTerritoryMap((prev) => !prev)}
              aria-label="Toggle organization territory map"
              title="Organization Territory Map"
            >
              <MapIcon />
            </Button>
          )}
          {canExcelImport && (
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => setIsImportOpen(true)}
              aria-label="Import regions from Excel"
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
            aria-label="Refresh regions"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && (
            <Button
              size="sm"
              onClick={() => {
                setShowAllTerritoryMap(false);
                workspace.startCreate();
              }}
            >
              <Plus data-icon="inline-start" />
              Create
            </Button>
          )}
        </>
      }
      isLoading={isRegionsLoading}
      isError={isError}
      errorDescription="Failed to load regions. Please check your network connection."
      onRetry={handleRefresh}
      isEmpty={filteredRegions.length === 0}
      emptyIcon={<Box className="size-5 text-muted-foreground" />}
      emptyTitle="No regions found"
      emptyDescription={
        searchTerm
          ? `No regions match "${searchTerm}".`
          : `No administrative divisions have been configured for ${activeOrgName} yet.`
      }
      emptyAction={
        searchTerm ? (
          <Button variant="neutral" size="sm" onClick={() => setSearchTerm("")}>
            Clear Search
          </Button>
        ) : canManage ? (
          <Button size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Create First Region
          </Button>
        ) : undefined
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {filteredRegions.map((region) => {
        const initials = region.name.slice(0, 2).toUpperCase();
        const depotCount = (depotsByRegionList.get(region.id) || []).length;
        return (
          <MasterListItem
            key={region.id}
            selected={
              !showAllTerritoryMap &&
              workspace.mode !== "create" &&
              workspace.selectedId === region.id
            }
            onSelect={() => {
              setShowAllTerritoryMap(false);
              workspace.selectItem(region.id);
            }}
            leading={
              <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                <AvatarFallback className="rounded-lg border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
            }
            title={region.name}
            subtitle={`Created ${formatDate(region.created_at)}`}
            trailing={
              <Badge variant="brand" className="tabular-nums text-[10px]">
                <Warehouse data-icon="inline-start" />
                {depotCount}
              </Badge>
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel = showAllTerritoryMap && canUsePAS ? (
    <DetailWorkspacePanel
      mode="view"
      icon={<MapIcon />}
      title="Organization Territory Map"
      subtitle={`All depot coverage zones across ${activeOrgName}`}
      actions={
        <Button
          variant="neutral"
          size="sm"
          onClick={() => setShowAllTerritoryMap(false)}
        >
          Back to Region Details
        </Button>
      }
    >
      <TerritoryCoverageMap
        summaries={territorySummaries}
        isLoading={isRegionsLoading || isTerritoryLoading}
        isError={isTerritoryError}
        onRetry={() => refetchTerritory()}
        activeRegionId={null}
        onFilterDepot={(summary) => handleNavigateFromDepotPin("depots", summary)}
        onNavigateModule={handleNavigateFromDepotPin}
      />
    </DetailWorkspacePanel>
  ) : workspace.mode === "create" || workspace.mode === "edit" ? (
    <DetailWorkspacePanel
      mode={workspace.mode}
      icon={workspace.mode === "create" ? <Plus /> : <Pencil />}
      title={
        workspace.mode === "create"
          ? "Create Region"
          : `Edit ${activeRegion?.name || "Region"}`
      }
      subtitle={
        workspace.mode === "create"
          ? `Add an administrative division to ${activeOrgName}.`
          : "Update administrative division parameters."
      }
      footer={
        <DetailFormFooter
          formId="region-workspace-form"
          onCancel={workspace.cancelForm}
          submitLabel={workspace.mode === "create" ? "Create Region" : "Save Changes"}
          submittingLabel={workspace.mode === "create" ? "Creating..." : "Saving..."}
          isSubmitting={isCreating || isUpdating}
          isDirty={workspace.isDirty}
        />
      }
    >
      <form id="region-workspace-form" onSubmit={handleFormSubmit} className="flex flex-col gap-5">
        <DetailSection
          title="Region Details"
          description={`Belongs to organization: ${activeOrgName}`}
          icon={<Box />}
        >
          <FieldGroup>
            <Field data-invalid={!!formNameError || undefined}>
              <FieldLabel htmlFor="region-name-field">Region Name *</FieldLabel>
              <Input
                id="region-name-field"
                value={formName}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (formNameError) setFormNameError("");
                }}
                placeholder="e.g. Bangalore Central Division"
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
      isEmpty={!activeRegion}
      emptyIcon={<Box className="size-5 text-muted-foreground" />}
      emptyTitle="Select a region"
      emptyDescription="Choose an administrative region from the left list to inspect its depots and territorial coverage."
      emptyAction={
        canManage ? (
          <Button size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Create Region
          </Button>
        ) : undefined
      }
      icon={<Box />}
      title={activeRegion?.name}
      subtitle={
        activeRegion
          ? `${activeOrgName} · Created ${formatDate(activeRegion.created_at)}`
          : undefined
      }
      badges={
        activeRegion && (
          <Badge variant="brand" className="tabular-nums">
            <Warehouse data-icon="inline-start" />
            {selectedRegionDepots.length} Depots
          </Badge>
        )
      }
      actions={
        activeRegion &&
        canManage && (
          <>
            <Button
              variant="neutral"
              size="sm"
              onClick={() => workspace.startEdit(activeRegion.id)}
            >
              <Pencil data-icon="inline-start" />
              Edit
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => handlePromptDelete(activeRegion)}
            >
              <Trash2 data-icon="inline-start" />
              Delete
            </Button>
          </>
        )
      }
    >
      {activeRegion && (
        <>
          <DetailMetricGrid
            items={[
              {
                label: "Assigned Depots",
                value: selectedRegionDepots.length,
                caption:
                  selectedRegionDepots.length === 1
                    ? "Operating terminal"
                    : "Operating terminals",
                icon: <Warehouse />,
                tone: "brand",
              },
              {
                label: "Parent Organization",
                value: activeOrgName,
                caption: "Administrative tenant",
                icon: <Building2 />,
                tone: "info",
              },
              {
                label: "Established",
                value: formatDate(activeRegion.created_at),
                caption: "Division created on",
                icon: <Calendar />,
                tone: "success",
              },
            ]}
          />

          <DetailSection
            title="Region Overview"
            description="Administrative territory metadata."
            icon={<Box />}
            tone="brand"
          >
            <DetailFieldGrid columns={3}>
              <DetailFieldRow
                label="Region Name"
                value={activeRegion.name}
                icon={<Box />}
                tone="brand"
              />
              <DetailFieldRow
                label="Organization"
                value={activeOrgName}
                icon={<Building2 />}
                tone="info"
              />
              <DetailFieldRow
                label="Created On"
                value={formatDate(activeRegion.created_at)}
                icon={<Calendar />}
              />
            </DetailFieldGrid>
          </DetailSection>

          <DetailSection
            title="Assigned Depots"
            description="Operating bus depots under this administrative region."
            icon={<Warehouse />}
            tone="info"
            actions={
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  setSelectedRegion(activeRegion);
                  setDepotsPageRegion(activeRegion);
                  navigate("/home/depots");
                }}
              >
                Open Depots
                <ArrowUpRight data-icon="inline-end" />
              </Button>
            }
          >
            {selectedRegionDepots.length === 0 ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-surface-sunken/50 p-4">
                <p className="text-xs text-muted-foreground">
                  No depots are currently assigned to this region.
                </p>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    setSelectedRegion(activeRegion);
                    setDepotsPageRegion(activeRegion);
                    navigate("/home/depots");
                  }}
                >
                  <Plus data-icon="inline-start" />
                  Configure Depot
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {selectedRegionDepots.map((depot) => (
                  <DetailLinkTile
                    key={depot.id}
                    title={depot.name}
                    description={`Created ${formatDate(depot.created_at)}`}
                    icon={<Warehouse />}
                    tone="brand"
                    onClick={() => {
                      setSelectedRegion(activeRegion);
                      setDepotsPageRegion(activeRegion);
                      setSelectedDepot(depot);
                      navigate("/home/depots");
                    }}
                  />
                ))}
              </div>
            )}
          </DetailSection>

          {canUsePAS && (
            <DetailSection
              title="Territory Coverage Map"
              description="Geographic footprint of depots and stops within this region."
              icon={<MapIcon />}
              tone="success"
              contentClassName="p-0"
            >
              <TerritoryCoverageMap
                summaries={territorySummaries}
                isLoading={isTerritoryLoading}
                isError={isTerritoryError}
                onRetry={() => refetchTerritory()}
                activeRegionId={activeRegion.id}
                onFilterDepot={(summary) => handleNavigateFromDepotPin("depots", summary)}
                onNavigateModule={handleNavigateFromDepotPin}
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
    </>
  );
}

export default RegionsPage;

