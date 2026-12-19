import { useState, useMemo, useEffect, useCallback } from "react";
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
import { formatDate } from "@/shared/utils/dateUtils";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import type {
  IStopWithAudio,
  IStopCreate,
  IStopUpdate,
  IStopAudio,
} from "@/shared/types/stop";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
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
import { StopCoordinatePreview } from "./components/StopCoordinatePreview";
import {
  DepotStopsReadinessMap,
  StopTriggerZoneMap,
} from "./components/DepotStopsReadinessMap";
import { StopFormPanel } from "./components/StopFormPanel";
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
  Map as MapIcon,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  Warehouse,
  Building2,
  Box,
  Download,
  FileSpreadsheet,
  Play,
  Pause,
  Pencil,
  Volume2,
  Compass,
  Calendar,
  FileAudio,
  CheckCircle2,
  Navigation,
} from "lucide-react";

const LIST_PAGE_SIZE = 20;

function getStopAudio(stop: IStopWithAudio): IStopAudio | null {
  if (!stop.stop_audios) return null;
  if (Array.isArray(stop.stop_audios)) {
    return stop.stop_audios[0] || null;
  }
  return stop.stop_audios;
}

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

  const isRegionOrDepotAdmin = viewScope === "region" || viewScope === "depot";
  const isDepotAdmin = viewScope === "depot";
  const canManage = can(PERMISSIONS.STOPS_MANAGE);
  const canExcelImport = canManage && hasFeature(FEATURES.EXCEL_IMPORT);
  const canManageAudio = can(PERMISSIONS.STOPS_AUDIO);

  const userRegionId = user?.region?.id || (user as any)?.region_id;
  const userDepotId = user?.depot?.id || (user as any)?.depot_id;

  // Destructive & Selection States
  const [deletingStop, setDeletingStop] = useState<IStopWithAudio | null>(null);
  const [isDeletingSingle, setIsDeletingSingle] = useState(false);
  const [selectedStopIds, setSelectedStopIds] = useState<string[]>([]);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExportingAudios, setIsExportingAudios] = useState(false);
  const [exportAudiosProgress, setExportAudiosProgress] = useState("");
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [showDepotMap, setShowDepotMap] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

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
    playAudio,
    handleCreate,
    handleUpdate,
    handleDelete,
    handleDeleteAudio,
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

  const getId = useCallback((s: IStopWithAudio) => s.id, []);
  const workspace = useMasterDetailState({
    items: filteredStops,
    getId,
  });

  const selectedStop = workspace.selectedItem;

  const totalPages = Math.max(1, Math.ceil(filteredStops.length / LIST_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedStops = useMemo(() => {
    const start = (safePage - 1) * LIST_PAGE_SIZE;
    return filteredStops.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredStops, safePage]);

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

  const allSelected =
    filteredStops.length > 0 &&
    filteredStops.every((s) => selectedStopIds.includes(s.id));

  if (!isPersonalScope && !activeOrgId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Building2 className="size-5 text-muted-foreground" />}
            title="No Organization Selected"
            description="Please choose an active organization from the top bar selector to manage its transit stops."
          />
        </div>
      </div>
    );
  }

  if (!isPersonalScope && regions.length === 0 && !isRegionsLoading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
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
        </div>
      </div>
    );
  }

  if (!isPersonalScope && depots.length === 0 && !isDepotsLoading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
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
        </div>
      </div>
    );
  }

  const selectedStopAudio = selectedStop ? getStopAudio(selectedStop) : null;

  const masterPanel = (
    <MasterListPanel
      title="Stops"
      icon={<MapPin />}
      count={filteredStops.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search stop name or coordinates..."
      filters={
        !isPersonalScope && (hasRegions || hasDepots) ? (
          <div className="grid grid-cols-2 gap-2">
            {hasRegions && (
              <Select
                value={selectedRegion?.id ?? ""}
                onValueChange={handleRegionChange}
                items={regionItems}
                disabled={isRegionOrDepotAdmin}
              >
                <SelectTrigger aria-label="Select Region" className="w-full">
                  <SelectValue placeholder="Region">
                    {(val: string | null) =>
                      val ? regionMap.get(val) || val : null
                    }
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
            )}

            {hasDepots && (
              <Select
                value={selectedDepot?.id ?? ""}
                onValueChange={handleDepotChange}
                items={depotItems}
                disabled={isDepotAdmin}
              >
                <SelectTrigger aria-label="Select Depot" className="w-full">
                  <SelectValue placeholder="Depot">
                    {(val: string | null) =>
                      val ? depotMap.get(val) || val : null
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
            )}
          </div>
        ) : undefined
      }
      bulkActions={
        filteredStops.length > 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(checked) => handleSelectAllChange(Boolean(checked))}
                aria-label="Select all stops"
              />
              <span>
                {selectedStopIds.length > 0
                  ? `${selectedStopIds.length} selected`
                  : "Select all"}
              </span>
            </label>
            <div className="flex items-center gap-1.5">
              {canManageAudio && stopsWithAudioCount > 0 && (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={handleExportStopAudios}
                  disabled={isExportingAudios || isRefreshing}
                >
                  {isExportingAudios ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      <span className="tabular-nums">{exportAudiosProgress}</span>
                    </>
                  ) : (
                    <>
                      <Download data-icon="inline-start" />
                      Audios ({stopsWithAudioCount})
                    </>
                  )}
                </Button>
              )}
              {selectedStopIds.length > 0 && canManage && (
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={() => setIsBulkDeleteOpen(true)}
                >
                  <Trash2 data-icon="inline-start" />
                  Delete ({selectedStopIds.length})
                </Button>
              )}
            </div>
          </div>
        ) : undefined
      }
      headerActions={
        <>
          <Button
            variant={showDepotMap ? "primary" : "secondary"}
            size="icon-sm"
            onClick={() => setShowDepotMap((prev) => !prev)}
            disabled={filteredStops.length === 0}
            aria-label={showDepotMap ? "Hide depot stops map" : "Show depot stops map"}
            title="Depot Stops Readiness Map"
          >
            <MapIcon />
          </Button>
          {canExcelImport && (
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => setIsImportOpen(true)}
              disabled={!isPersonalScope && !selectedDepot}
              aria-label="Import stops from Excel"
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
            aria-label="Refresh stops"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && (
            <Button
              size="sm"
              onClick={workspace.startCreate}
              disabled={!isPersonalScope && !selectedDepot}
            >
              <Plus data-icon="inline-start" />
              Add
            </Button>
          )}
        </>
      }
      isLoading={isStopsLoading || isRegionsLoading || isDepotsLoading}
      isEmpty={filteredStops.length === 0}
      emptyIcon={<MapPin className="size-5 text-muted-foreground" />}
      emptyTitle="No Transit Stops Found"
      emptyDescription={
        searchTerm
          ? `No stops match "${searchTerm}".`
          : isPersonalScope
            ? "No personal transit stops have been created yet."
            : `No transit stops have been configured for ${selectedDepot?.name || "this depot"} yet.`
      }
      emptyAction={
        canManage && (isPersonalScope || selectedDepot) ? (
          <Button size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Add Stop
          </Button>
        ) : undefined
      }
      footer={
        <MasterListPagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredStops.length}
          pageSize={LIST_PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="stops"
        />
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {paginatedStops.map((stop) => {
        const audio = getStopAudio(stop);
        const isPlaying = Boolean(audio?.url && playingAudioUrl === audio.url);
        const hasDown = Boolean(stop.down_latitude && stop.down_longitude);

        return (
          <MasterListItem
            key={stop.id}
            selected={
              !showDepotMap &&
              workspace.mode !== "create" &&
              workspace.selectedId === stop.id
            }
            onSelect={() => {
              setShowDepotMap(false);
              workspace.selectItem(stop.id);
            }}
            checked={selectedStopIds.includes(stop.id)}
            onCheckedChange={(checked) => handleSelectedChange(stop.id, checked)}
            checkboxAriaLabel={`Select stop ${stop.name}`}
            inactive={stop.active === false}
            title={stop.name}
            subtitle={
              stop.up_latitude && stop.up_longitude
                ? `${Number(stop.up_latitude).toFixed(4)}, ${Number(stop.up_longitude).toFixed(4)}`
                : "Coordinates pending"
            }
            trailing={
              audio?.url ? (
                <Button
                  type="button"
                  variant={isPlaying ? "primary" : "secondary"}
                  size="icon-xs"
                  onClick={() => playAudio(audio.url)}
                  aria-label={isPlaying ? "Pause stop audio" : "Play stop audio"}
                >
                  {isPlaying ? <Pause /> : <Play />}
                </Button>
              ) : undefined
            }
            meta={
              <>
                <Badge
                  variant={audio?.url ? "success" : "secondary"}
                  className="text-[10px]"
                >
                  <Volume2 data-icon="inline-start" />
                  {audio?.url ? "Audio" : "No Audio"}
                </Badge>
                {hasDown && (
                  <Badge variant="outline" className="text-[10px]">
                    Up &amp; Down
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
    showDepotMap ? (
      <DetailWorkspacePanel
        mode="view"
        icon={<MapIcon />}
        title="Depot Stops Readiness Map"
        subtitle={`${selectedDepot?.name || "Personal Stops"} · ${filteredStops.length} stop(s) in view`}
        actions={
          <Button
            variant="neutral"
            size="sm"
            onClick={() => setShowDepotMap(false)}
          >
            Back to Stop Details
          </Button>
        }
      >
        <DepotStopsReadinessMap
          stops={filteredStops}
          playingAudioUrl={playingAudioUrl}
          onPlayAudio={playAudio}
          onSelectStop={(stopId) => {
            setShowDepotMap(false);
            workspace.selectItem(stopId);
          }}
        />
      </DetailWorkspacePanel>
    ) : workspace.mode === "create" || workspace.mode === "edit" ? (
      <StopFormPanel
        stop={workspace.mode === "edit" ? selectedStop : null}
        depotId={isPersonalScope ? null : selectedDepot?.id}
        organizationId={isPersonalScope ? null : activeOrgId}
        createdBy={isPersonalScope ? personalUserId : null}
        canManageAudio={canManageAudio}
        onCancel={workspace.cancelForm}
        onDirtyChange={workspace.setIsDirty}
        onSave={async (payload, audioFile, deleteExistingAudio, existingAudio) => {
          if (workspace.mode === "edit" && selectedStop) {
            return handleUpdate(
              selectedStop.id,
              payload as IStopUpdate,
              audioFile,
              deleteExistingAudio,
              existingAudio
            );
          }
          return handleCreate(payload as IStopCreate, audioFile);
        }}
        onSaved={(savedId) => workspace.completeSave(savedId)}
      />
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!selectedStop}
        emptyIcon={<MapPin className="size-5 text-muted-foreground" />}
        emptyTitle="Select a transit stop"
        emptyDescription="Choose a bus stop from the left list to inspect its GPS coordinates, map location, and PAS audio announcement."
        emptyAction={
          canManage && (isPersonalScope || selectedDepot) ? (
            <Button size="sm" onClick={workspace.startCreate}>
              <Plus data-icon="inline-start" />
              Add Stop
            </Button>
          ) : undefined
        }
        icon={<MapPin />}
        title={selectedStop?.name}
        subtitle={
          selectedStop
            ? `${selectedDepot?.name || "Personal Stops"} · Created ${formatDate(selectedStop.created_at)}`
            : undefined
        }
        badges={
          selectedStop && (
            <>
              <Badge variant={selectedStop.active !== false ? "success" : "secondary"}>
                {selectedStop.active !== false ? "Active" : "Inactive"}
              </Badge>
              <Badge variant={selectedStopAudio?.url ? "brand" : "outline"}>
                <Volume2 data-icon="inline-start" />
                {selectedStopAudio?.url ? "PAS Audio Ready" : "No Audio"}
              </Badge>
            </>
          )
        }
        actions={
          selectedStop &&
          canManage && (
            <>
              <Button
                variant="neutral"
                size="sm"
                onClick={() => workspace.startEdit(selectedStop.id)}
              >
                <Pencil data-icon="inline-start" />
                Edit Stop &amp; Audio
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeletingStop(selectedStop)}
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </>
          )
        }
      >
        {selectedStop && (
          <>
            <DetailMetricGrid
              items={[
                {
                  label: "Stop Status",
                  value: selectedStop.active !== false ? "Active" : "Inactive",
                  caption:
                    selectedStop.active !== false
                      ? "Available for routes"
                      : "Excluded from routes",
                  icon: <CheckCircle2 />,
                  tone: selectedStop.active !== false ? "success" : "warning",
                },
                {
                  label: "Up Waypoint",
                  value:
                    selectedStop.up_latitude && selectedStop.up_longitude
                      ? "Configured"
                      : "Pending",
                  caption:
                    selectedStop.up_latitude && selectedStop.up_longitude
                      ? `${Number(selectedStop.up_latitude).toFixed(4)}, ${Number(selectedStop.up_longitude).toFixed(4)}`
                      : "Outbound GPS not set",
                  icon: <Navigation />,
                  tone:
                    selectedStop.up_latitude && selectedStop.up_longitude
                      ? "brand"
                      : "warning",
                },
                {
                  label: "Down Waypoint",
                  value:
                    selectedStop.down_latitude && selectedStop.down_longitude
                      ? "Configured"
                      : "Optional",
                  caption:
                    selectedStop.down_latitude && selectedStop.down_longitude
                      ? `${Number(selectedStop.down_latitude).toFixed(4)}, ${Number(selectedStop.down_longitude).toFixed(4)}`
                      : "Defaults to Up stop",
                  icon: <Compass />,
                  tone:
                    selectedStop.down_latitude && selectedStop.down_longitude
                      ? "info"
                      : "neutral",
                },
                {
                  label: "PAS Audio",
                  value: selectedStopAudio?.url ? "Ready" : "Not Set",
                  caption: selectedStopAudio?.file_name || "No announcement clip",
                  icon: <Volume2 />,
                  tone: selectedStopAudio?.url ? "success" : "warning",
                },
              ]}
            />

            <DetailSection
              title="Stop Metadata & Coordinates"
              description="Up (Outbound) and Down (Return) GPS trigger coordinates."
              icon={<Compass />}
              tone="brand"
            >
              <div className="flex flex-col gap-4">
                <DetailFieldGrid columns={2}>
                  <DetailFieldRow
                    label="Stop Name"
                    value={selectedStop.name}
                    icon={<MapPin />}
                    tone="brand"
                  />
                  <DetailFieldRow
                    label="Created On"
                    value={formatDate(selectedStop.created_at)}
                    icon={<Calendar />}
                  />
                  <DetailFieldRow
                    label="Up (Outbound)"
                    icon={<Navigation />}
                    tone="brand"
                    value={
                      selectedStop.up_latitude && selectedStop.up_longitude
                        ? `${selectedStop.up_latitude}, ${selectedStop.up_longitude}`
                        : "Not set"
                    }
                    mono
                  />
                  <DetailFieldRow
                    label="Down (Return)"
                    icon={<Compass />}
                    tone="info"
                    value={
                      selectedStop.down_latitude && selectedStop.down_longitude
                        ? `${selectedStop.down_latitude}, ${selectedStop.down_longitude}`
                        : "Not configured"
                    }
                    mono
                  />
                </DetailFieldGrid>

                <StopTriggerZoneMap stop={selectedStop} />

                <div className="grid grid-cols-1 gap-3.5 border-t border-border/80 pt-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-2.5 rounded-xl border border-brand-border/60 bg-surface-sunken/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Up Direction Map Preview
                      </span>
                      <Badge variant="brand" className="text-[10px]">
                        Outbound
                      </Badge>
                    </div>
                    <StopCoordinatePreview
                      stopName={selectedStop.name}
                      direction="up"
                      latitude={selectedStop.up_latitude}
                      longitude={selectedStop.up_longitude}
                      oppositeLatitude={selectedStop.down_latitude}
                      oppositeLongitude={selectedStop.down_longitude}
                    />
                  </div>
                  <div className="flex flex-col gap-2.5 rounded-xl border border-info/30 bg-surface-sunken/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Down Direction Map Preview
                      </span>
                      <Badge variant="info" className="text-[10px]">
                        Return
                      </Badge>
                    </div>
                    <StopCoordinatePreview
                      stopName={selectedStop.name}
                      direction="down"
                      latitude={selectedStop.down_latitude}
                      longitude={selectedStop.down_longitude}
                      oppositeLatitude={selectedStop.up_latitude}
                      oppositeLongitude={selectedStop.up_longitude}
                    />
                  </div>
                </div>
              </div>
            </DetailSection>

            {canManageAudio && (
              <DetailSection
                title="Public Address Audio Announcement"
                description="Audio clip announced when a bus approaches or reaches this stop."
                icon={<Volume2 />}
                tone={selectedStopAudio?.url ? "success" : "warning"}
                actions={
                  canManage && (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => workspace.startEdit(selectedStop.id)}
                    >
                      <Pencil data-icon="inline-start" />
                      {selectedStopAudio?.url ? "Replace / Edit Audio" : "Configure Audio"}
                    </Button>
                  )
                }
              >
                {selectedStopAudio?.url ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant={
                          playingAudioUrl === selectedStopAudio.url
                            ? "primary"
                            : "secondary"
                        }
                        onClick={() => playAudio(selectedStopAudio.url)}
                        aria-label={
                          playingAudioUrl === selectedStopAudio.url
                            ? "Pause audio"
                            : "Play audio"
                        }
                      >
                        {playingAudioUrl === selectedStopAudio.url ? (
                          <Pause />
                        ) : (
                          <Play />
                        )}
                      </Button>
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-success/35 bg-success-subtle text-success-subtle-foreground">
                            <FileAudio className="size-3.5" />
                          </span>
                          <span className="truncate font-mono text-xs font-semibold text-foreground">
                            {selectedStopAudio.file_name}
                          </span>
                          <Badge variant="success" className="shrink-0 text-[10px]">
                            Ready
                          </Badge>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Ready for PAS announcement playback on waypoint approach
                        </span>
                      </div>
                    </div>

                    {canManage && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="xs"
                        onClick={() => handleDeleteAudio(selectedStop)}
                      >
                        <Trash2 data-icon="inline-start" />
                        Remove Audio
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-background p-4">
                    <p className="text-xs text-muted-foreground">
                      No audio announcement attached yet. Click &ldquo;Configure Audio&rdquo; to generate one with Edge-TTS or upload an MP3/WAV file.
                    </p>
                    {canManage && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => workspace.startEdit(selectedStop.id)}
                      >
                        <Volume2 data-icon="inline-start" />
                        Add Audio
                      </Button>
                    )}
                  </div>
                )}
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
    </>
  );
}

export default StopsPage;
