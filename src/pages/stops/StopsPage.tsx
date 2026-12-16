import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import { cn } from "cn";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS, FEATURES } from "@/core/access/registry";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { useStops } from "@/features/stops/hooks/useStops";
import { notify } from "@/core/notifications/notificationService";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import type { IStopWithAudio, IStopCreate, IStopUpdate } from "@/shared/types/stop";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { Field, FieldLabel } from "@/components/ui/field";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { StopsTable } from "./components/StopsTable";
import { StopDialog } from "./components/StopDialog";
import { StopAudioDialog } from "./components/StopAudioDialog";
import { DeleteSelectedStopsDialog } from "./components/DeleteSelectedStopsDialog";
import { DeleteStopDialog } from "./components/DeleteStopDialog";
import { ExcelImportDialog } from "@/components/common/ExcelImportDialog";
import { validateStopImportRows } from "@/shared/utils/excelImport";
import { supabase } from "@/integrations/supabase/client";
import {
  exportAudiosToZip,
  type IExportAudioItem,
} from "@/shared/utils/audioExport";
import {
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  Warehouse,
  Building2,
  Box,
  Download,
  FileSpreadsheet,
} from "lucide-react";

export function StopsPage() {
  const { user, can, hasFeature, scopeOf, isRegularCustomer } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const { selectedDepot, setSelectedDepot } = useDepotStore();
  const selectedRegion = useRegionStore((state) => state.selectedRegion);
  const setSelectedRegionInStore = useRegionStore((state) => state.setSelectedRegion);

  const viewScope = scopeOf(PERMISSIONS.STOPS_VIEW);
  const isPersonalScope = isRegularCustomer || viewScope === "own";
  const personalUserId = user?.id || null;

  const activeOrgId = isPersonalScope
    ? null
    : selectedOrganization?.id || user?.organization_id || user?.organization?.id;
  const activeOrgName =
    selectedOrganization?.name || user?.organization?.name || "Organization";

  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const isDepotAdmin = viewScope === "depot";
  const canManage = can(PERMISSIONS.STOPS_MANAGE);
  const canExcelImport = canManage && hasFeature(FEATURES.EXCEL_IMPORT);
  const canManageAudio = can(PERMISSIONS.STOPS_AUDIO);

  const userRegionId = user?.region?.id || (user as any)?.region_id;
  const userDepotId = user?.depot?.id || (user as any)?.depot_id;

  // Dialog & Selection States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStop, setEditingStop] = useState<IStopWithAudio | null>(null);
  const [audioDialogStop, setAudioDialogStop] = useState<IStopWithAudio | null>(null);
  const [deletingStop, setDeletingStop] = useState<IStopWithAudio | null>(null);
  const [isDeletingSingle, setIsDeletingSingle] = useState(false);
  const [selectedStopIds, setSelectedStopIds] = useState<string[]>([]);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExportingAudios, setIsExportingAudios] = useState(false);
  const [exportAudiosProgress, setExportAudiosProgress] = useState("");
  const [isImportOpen, setIsImportOpen] = useState(false);

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  // Fetch Regions for this organization
  const {
    data: regionData,
    isLoading: isRegionsLoading,
    refetch: refetchRegions,
  } = regionCrud.useList({
    filters: {
      organization_id: activeOrgId || "",
    },
    orderBy: { column: "created_at", ascending: true },
    skip: !activeOrgId,
  });

  // Fetch Depots for selected region
  const {
    data: depotData,
    isLoading: isDepotsLoading,
    refetch: refetchDepots,
  } = depotCrud.useList({
    filters: {
      region_id: selectedRegion?.id || "",
    },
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

  const hasRegions = regions.length > 0;
  const hasDepots = depots.length > 0;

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
        setSelectedRegionInStore(null);
      }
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

    const isSelectedRegionValid = regions.some(
      (region) => region.id === selectedRegion?.id
    );

    if (!isSelectedRegionValid && regions.length > 0) {
      setSelectedRegionInStore(regions[0] || null);
    }
  }, [regions, regionData, selectedRegion, setSelectedRegionInStore, isRegionOrDepotAdmin, user, userRegionId]);

  // Auto-select or validate Depot
  useEffect(() => {
    if (!depotData) return;

    if (depots.length === 0) {
      if (selectedDepot) {
        setSelectedDepot(null);
      }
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
  }, [depots, depotData, selectedDepot, setSelectedDepot, isDepotAdmin, user, userDepotId]);

  // ─── Stops Hook ─────────────────────────────────────────────────────────────
  const {
    stops,
    filteredStops,
    isLoading: isStopsLoading,
    searchTerm,
    setSearchTerm,
    playingAudioUrl,
    uploadingStopId,
    generatingStopId,
    playAudio,
    handleCreate,
    handleUpdate,
    handleDelete,
    handleDeleteAudio,
    handleUploadAudio,
    handleDeleteSelected,
    refetch: refetchStops,
  } = useStops(
    isPersonalScope ? null : selectedDepot?.id,
    isPersonalScope ? null : activeOrgId,
    {
      isRegular: isPersonalScope,
      createdBy: personalUserId,
    }
  );

  // Clear selections when depot or search changes
  useEffect(() => {
    setSelectedStopIds([]);
  }, [selectedDepot?.id, searchTerm, isPersonalScope]);

  // Handle Refresh
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        ...(!isPersonalScope && activeOrgId ? [refetchRegions(), refetchDepots()] : []),
        refetchStops(),
      ]);
      notify.success("Stops refreshed successfully");
    } catch {
      notify.error("Failed to refresh stops");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleRegionChange = (val: string | null) => {
    if (!val) return;
    const match = regions.find((r) => r.id === val) || null;
    setSelectedRegionInStore(match);
  };

  const handleDepotChange = (val: string | null) => {
    if (!val) return;
    const match = depots.find((d) => d.id === val) || null;
    setSelectedDepot(match);
  };

  // Multi-stop Selection Handlers
  const handleSelectedChange = (stopId: string, selected: boolean) => {
    setSelectedStopIds((prev) =>
      selected ? [...prev, stopId] : prev.filter((id) => id !== stopId)
    );
  };

  const handleSelectAllChange = (checked: boolean) => {
    if (checked && filteredStops.length > 0) {
      setSelectedStopIds(filteredStops.map((s) => s.id));
    } else {
      setSelectedStopIds([]);
    }
  };

  // Confirm Bulk Delete Selected Stops
  const onConfirmBulkDelete = async () => {
    if (selectedStopIds.length === 0) return;
    try {
      setIsDeletingBulk(true);
      await handleDeleteSelected(selectedStopIds);
      setSelectedStopIds([]);
      setIsBulkDeleteOpen(false);
    } catch {
      // Notification handled in hook
    } finally {
      setIsDeletingBulk(false);
    }
  };

  // Single Stop Delete
  const handleConfirmSingleDelete = async () => {
    if (!deletingStop) return;
    try {
      setIsDeletingSingle(true);
      await handleDelete(deletingStop);
      setSelectedStopIds((prev) => prev.filter((id) => id !== deletingStop.id));
      setDeletingStop(null);
    } catch {
      // Notification handled in hook
    } finally {
      setIsDeletingSingle(false);
    }
  };

  // Audio Studio Dialog Save Handler
  const handleSaveAudioDialog = async (
    _stopId: string,
    newAudioFile?: File | null,
    deleteExisting?: boolean
  ) => {
    if (!audioDialogStop) return;
    if (newAudioFile) {
      await handleUploadAudio(audioDialogStop, newAudioFile);
    } else if (deleteExisting) {
      await handleDeleteAudio(audioDialogStop);
    }
  };

  const stopsWithAudioCount = useMemo(() => {
    return stops.filter((s) => {
      const audio = Array.isArray(s.stop_audios) ? s.stop_audios[0] : s.stop_audios;
      return Boolean(audio && audio.url);
    }).length;
  }, [stops]);

  const handleExportStopAudios = async () => {
    const stopsWithAudio = stops.filter((s) => {
      const audio = Array.isArray(s.stop_audios) ? s.stop_audios[0] : s.stop_audios;
      return Boolean(audio && audio.url);
    });

    if (stopsWithAudio.length === 0) {
      notify.info("No stop audio recordings available to export.");
      return;
    }

    try {
      setIsExportingAudios(true);
      setExportAudiosProgress("0%");

      const items: IExportAudioItem[] = stopsWithAudio.map((s) => {
        const audio = Array.isArray(s.stop_audios) ? s.stop_audios[0] : s.stop_audios!;
        const ext = audio.file_name?.split(".").pop() || "mp3";
        const cleanStopName = s.name
          .trim()
          .toLowerCase()
          .replace(/[^\w\s-]/g, "")
          .replace(/\s+/g, "-")
          .replace(/-+/g, "-");
        return {
          url: audio.url,
          fileName: `${cleanStopName || "stop"}.${ext}`,
        };
      });

      const depotSlug = selectedDepot?.name
        ? `${selectedDepot.name.trim().toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-")}-`
        : "";

      const result = await exportAudiosToZip(
        items,
        `${depotSlug}stop-audios-${Date.now()}.zip`,
        (p) => setExportAudiosProgress(`${p.percent}%`)
      );

      notify.success(`Exported ${result.count} stop audio files to ${result.zipName}`);
    } catch (err: any) {
      console.error("[StopsPage] Export audios error:", err);
      notify.error(err.message || "Failed to export stop audios.");
    } finally {
      setIsExportingAudios(false);
      setExportAudiosProgress("");
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Stops"
        icon={<MapPin />}
        count={filteredStops.length}
        description={
          isPersonalScope
            ? "Manage your personal bus stops, coordinate waypoints, and PAS announcement audio."
            : `Manage transit stops, coordinate waypoints, and audio announcements for ${activeOrgName}${
                selectedDepot ? ` — ${selectedDepot.name}` : ""
              }.`
        }
        actions={
          <>
            {canManageAudio && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportStopAudios}
                disabled={isExportingAudios || isRefreshing || stopsWithAudioCount === 0}
                title={
                  stopsWithAudioCount === 0
                    ? "No stop audio recordings available to export"
                    : "Download all stop audio files for this depot as a ZIP archive"
                }
              >
                {isExportingAudios ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    <span className="tabular-nums">Exporting ({exportAudiosProgress})...</span>
                  </>
                ) : (
                  <>
                    <Download data-icon="inline-start" />
                    <span className="tabular-nums">Export Audios ({stopsWithAudioCount})</span>
                  </>
                )}
              </Button>
            )}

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

            {canExcelImport && (
              <Button
                variant="neutral"
                size="sm"
                onClick={() => setIsImportOpen(true)}
                disabled={!isPersonalScope && !selectedDepot}
                title={
                  !isPersonalScope && !selectedDepot
                    ? "Select a depot first"
                    : "Import Stops from Excel"
                }
              >
                <FileSpreadsheet data-icon="inline-start" />
                Import Excel
              </Button>
            )}
            {canManage && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingStop(null);
                  setIsFormOpen(true);
                }}
                disabled={!isPersonalScope && !selectedDepot}
                title={!isPersonalScope && !selectedDepot ? "Select a depot first" : undefined}
              >
                <Plus data-icon="inline-start" />
                Add Stop
              </Button>
            )}

            {selectedStopIds.length > 0 && canManage && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setIsBulkDeleteOpen(true)}
              >
                <Trash2 data-icon="inline-start" />
                <span className="tabular-nums">Delete ({selectedStopIds.length})</span>
              </Button>
            )}
          </>
        }
      />

      {/* Filter Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs lg:flex-row lg:items-end">
        <div className="flex max-w-3xl flex-1 flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <Field className="min-w-[220px] flex-1">
            <FieldLabel htmlFor="stops-search">Search</FieldLabel>
            <SearchInput
              id="stops-search"
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Search by stop name or coordinates..."
            />
          </Field>

          {!isPersonalScope && hasRegions && (
            <Field className="w-full shrink-0 sm:w-[190px]">
              <FieldLabel htmlFor="stops-region-select">Select Region</FieldLabel>
              <Select
                value={selectedRegion?.id ?? ""}
                onValueChange={handleRegionChange}
                items={regionItems}
                disabled={isRegionOrDepotAdmin}
              >
                <SelectTrigger id="stops-region-select" className="w-full">
                  <SelectValue placeholder="Select region...">
                    {(val: string | null) => {
                      if (!val) return null;
                      return regionMap.get(val) || val;
                    }}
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
            </Field>
          )}

          {!isPersonalScope && hasDepots && (
            <Field className="w-full shrink-0 sm:w-[190px]">
              <FieldLabel htmlFor="stops-depot-select">Select Depot</FieldLabel>
              <Select
                value={selectedDepot?.id ?? ""}
                onValueChange={handleDepotChange}
                items={depotItems}
                disabled={isDepotAdmin}
              >
                <SelectTrigger id="stops-depot-select" className="w-full">
                  <SelectValue placeholder="Select depot...">
                    {(val: string | null) => {
                      if (!val) return null;
                      return depotMap.get(val) || val;
                    }}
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
      </div>

      {/* Meta Bar */}
      <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
        <span>
          Showing <strong className="text-foreground">{filteredStops.length}</strong> of{" "}
          <strong className="text-foreground">{stops.length}</strong> records
        </span>

        {selectedStopIds.length > 0 && (
          <Badge variant="secondary" className="tabular-nums">
            {selectedStopIds.length} selected
          </Badge>
        )}
      </div>

      {/* Main Content Area */}
      {!isPersonalScope && !activeOrgId ? (
        <EmptyState
          icon={<Building2 className="size-5 text-muted-foreground" />}
          title="No Organization Selected"
          description="Please choose an active organization from the top bar selector to manage its transit stops."
        />
      ) : !isPersonalScope && regions.length === 0 && !isRegionsLoading ? (
        <EmptyState
          icon={<Box className="size-5 text-warning" />}
          title="No Administrative Regions Found"
          description="Stops belong to operational depots inside administrative regions. Please configure at least one region first."
          action={
            <Button render={<Link to="/home/regions" />} nativeButton={false} size="sm">
              <Plus data-icon="inline-start" />
              Configure Regions First
            </Button>
          }
        />
      ) : !isPersonalScope && depots.length === 0 && !isDepotsLoading ? (
        <EmptyState
          icon={<Warehouse className="size-5 text-warning" />}
          title="No Depots Found"
          description={`No operational depots have been created for ${
            selectedRegion?.name || "this region"
          }. Stops must belong to a depot facility.`}
          action={
            <Button render={<Link to="/home/depots" />} nativeButton={false} size="sm">
              <Plus data-icon="inline-start" />
              Configure Depots First
            </Button>
          }
        />
      ) : !isPersonalScope && !selectedDepot ? (
        <EmptyState
          icon={<Warehouse className="size-5 text-muted-foreground" />}
          title="No Depot Selected"
          description="Please choose a region and depot from the dropdowns above to manage its transit stops and audio announcements."
        />
      ) : stops.length === 0 && !isStopsLoading ? (
        <EmptyState
          icon={<MapPin className="size-5 text-muted-foreground" />}
          title="No Transit Stops Found"
          description={
            isPersonalScope
              ? "No personal transit stops have been created yet. Add your first stop to set up coordinates and voice announcements."
              : `No transit stops have been configured for ${selectedDepot?.name} yet. Create your first stop to set up coordinates and announcement audio.`
          }
          action={
            canManage ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingStop(null);
                  setIsFormOpen(true);
                }}
              >
                <Plus data-icon="inline-start" />
                Add Stop
              </Button>
            ) : undefined
          }
        />
      ) : (
        <StopsTable
          stops={filteredStops}
          selectedStopIds={selectedStopIds}
          onSelectedChange={handleSelectedChange}
          onSelectAllChange={handleSelectAllChange}
          isLoading={isStopsLoading}
          uploadingStopId={uploadingStopId}
          generatingStopId={generatingStopId}
          playingAudioUrl={playingAudioUrl}
          onPlayAudio={playAudio}
          onUploadAudio={handleUploadAudio}
          onDeleteAudio={handleDeleteAudio}
          onGenerateAudio={(stop) => {
            setAudioDialogStop(stop);
          }}
          onEdit={(stop) => {
            setEditingStop(stop);
            setIsFormOpen(true);
          }}
          onDelete={(stop) => {
            setDeletingStop(stop);
          }}
          canManage={canManage}
          canManageAudio={canManageAudio}
        />
      )}

      {/* Dedicated Edge-TTS & Audio Announcement Studio Dialog */}
      <StopAudioDialog
        open={Boolean(audioDialogStop)}
        onOpenChange={(open) => !open && setAudioDialogStop(null)}
        stop={audioDialogStop}
        onSave={handleSaveAudioDialog}
      />

      {/* Create / Edit Stop Dialog */}
      {(isPersonalScope || (selectedDepot && activeOrgId)) && (
        <StopDialog
          open={isFormOpen}
          onOpenChange={setIsFormOpen}
          stop={editingStop}
          depotId={isPersonalScope ? null : selectedDepot?.id}
          organizationId={isPersonalScope ? null : activeOrgId}
          createdBy={isPersonalScope ? personalUserId : null}
          canManageAudio={canManageAudio}
          onSave={async (payload, audioFile, deleteExistingAudio, existingAudio) => {
            if (editingStop) {
              await handleUpdate(
                editingStop.id,
                payload as IStopUpdate,
                audioFile,
                deleteExistingAudio,
                existingAudio
              );
            } else {
              await handleCreate(payload as IStopCreate, audioFile);
            }
          }}
        />
      )}

      {/* Delete Single Stop Confirmation Modal */}
      <DeleteStopDialog
        stop={deletingStop}
        open={Boolean(deletingStop)}
        onOpenChange={(open) => !open && setDeletingStop(null)}
        isDeleting={isDeletingSingle}
        onConfirm={handleConfirmSingleDelete}
      />

      {/* Delete Selected Stops Confirmation Modal */}
      <DeleteSelectedStopsDialog
        open={isBulkDeleteOpen}
        onOpenChange={setIsBulkDeleteOpen}
        depotName={isPersonalScope ? undefined : selectedDepot?.name}
        selectedCount={selectedStopIds.length}
        isDeleting={isDeletingBulk}
        onConfirm={onConfirmBulkDelete}
      />

      {(isPersonalScope || (selectedDepot && activeOrgId)) && (
        <ExcelImportDialog
          open={isImportOpen}
          onOpenChange={setIsImportOpen}
          entity="stops"
          title="Import Stops from Excel"
          description={
            isPersonalScope
              ? "Batch create personal stops. Audio announcements can be generated manually afterward per stop."
              : `Batch create stops for ${selectedDepot?.name}. Audio announcements can be generated manually afterward per stop.`
          }
          sampleRows={[
            {
              name: "Majestic Bus Station",
              up_latitude: "12.9767",
              up_longitude: "77.5713",
              down_latitude: "12.9768",
              down_longitude: "77.5715",
              active: "true",
            },
          ]}
          validateRows={(headers, rawRows) =>
            validateStopImportRows({
              headers,
              rawRows,
              organizationId: isPersonalScope ? null : activeOrgId || null,
              depotId: isPersonalScope ? null : selectedDepot?.id || null,
              createdBy: isPersonalScope ? personalUserId : null,
              existingStopNames: (stops || []).map((s) => s.name),
            })
          }
          onImportBatch={async (payloads) => {
            const { error } = await supabase.from("stops").insert(payloads);
            if (error) throw new Error(error.message);
            await refetchStops();
            notify.success(
              `Imported ${payloads.length} stop(s). You can now generate audio manually for each stop.`
            );
          }}
        />
      )}
    </PageContainer>
  );
}

export default StopsPage;
