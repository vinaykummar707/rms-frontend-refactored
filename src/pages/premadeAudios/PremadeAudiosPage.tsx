import { useState, useMemo, useCallback } from "react";
import { cn } from "cn";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import {
  usePremadeAudios,
  type PremadeAudioScopeFilter,
} from "@/features/premadeAudios/hooks/usePremadeAudios";
import { PremadeAudioStudioPanel } from "./components/PremadeAudioStudioPanel";
import { DeletePremadeAudioDialog } from "./components/DeletePremadeAudioDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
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
import { notify } from "@/core/notifications/notificationService";
import { formatDate } from "@/shared/utils/dateUtils";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import {
  exportAudiosToZip,
  type IExportAudioItem,
} from "@/shared/utils/audioExport";
import { slugifyText } from "@/features/premadeAudios/services/premadeAudioService";
import {
  Volume2,
  RefreshCw,
  Sparkles,
  Download,
  Globe,
  Building2,
  Layers,
  User as UserIcon,
  Play,
  Pause,
  Pencil,
  Trash2,
  FileAudio,
  Languages,
  Calendar,
  Gauge,
  Mic,
} from "lucide-react";

const LIST_PAGE_SIZE = 20;

export function PremadeAudiosPage() {
  const { user, can, isSuperAdmin, isRegularCustomer } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const canViewPremade = can(PERMISSIONS.PREMADE_AUDIOS_VIEW);
  const canManagePremade = can(PERMISSIONS.PREMADE_AUDIOS_MANAGE);
  const personalCreatedBy = user?.user_id || user?.id || null;
  const personalOwnerIds = useMemo(
    () => [user?.user_id, user?.id].filter((id): id is string => Boolean(id)),
    [user?.user_id, user?.id]
  );

  const activeOrgId = useMemo(() => {
    if (isSuperAdmin) {
      return selectedOrganization?.id ?? null;
    }
    return user?.organization_id || user?.organization?.id || null;
  }, [isSuperAdmin, selectedOrganization?.id, user?.organization_id, user?.organization?.id]);

  const activeOrgName = useMemo(() => {
    if (isSuperAdmin) {
      return selectedOrganization?.name || "All Organizations";
    }
    return user?.organization?.name || "Organization";
  }, [isSuperAdmin, selectedOrganization?.name, user?.organization?.name]);

  const [prevSelectedOrgId, setPrevSelectedOrgId] = useState<string | null>(
    selectedOrganization?.id ?? null
  );
  const isPersonalUser = !isSuperAdmin && (isRegularCustomer || !activeOrgId);

  const [scopeTab, setScopeTab] = useState<PremadeAudioScopeFilter>(() => {
    if (isSuperAdmin) {
      return selectedOrganization?.id ? "org" : "global";
    }
    if (activeOrgId) return "org";
    return canManagePremade ? "personal" : "global";
  });

  if (isSuperAdmin && (selectedOrganization?.id ?? null) !== prevSelectedOrgId) {
    setPrevSelectedOrgId(selectedOrganization?.id ?? null);
    setScopeTab(selectedOrganization?.id ? "org" : "global");
  }

  const effectiveScopeTab: PremadeAudioScopeFilter =
    !activeOrgId && scopeTab === "org"
      ? canManagePremade
        ? "personal"
        : "global"
      : scopeTab;

  const targetCreateOrgId = useMemo(() => {
    if (!isSuperAdmin) return activeOrgId;
    if (effectiveScopeTab === "global") return null;
    return activeOrgId;
  }, [isSuperAdmin, activeOrgId, effectiveScopeTab]);

  const targetScopeLabel = targetCreateOrgId
    ? activeOrgName
    : isPersonalUser
      ? "Personal Library"
      : "Global (Master)";

  const {
    filteredAudios,
    isLoading,
    isDeleting,
    searchTerm,
    setSearchTerm,
    playingAudioUrl,
    playAudio,
    handleUpload,
    handleUpdate,
    handleDelete,
    refetch,
  } = usePremadeAudios({
    organizationId: activeOrgId,
    createdByIds: personalOwnerIds,
    scope: effectiveScopeTab,
    includeOrganization: true,
    skip: !canViewPremade,
  });

  const [deletingAudio, setDeletingAudio] = useState<IPremadeAudio | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState("");
  const [selectedAudioIds, setSelectedAudioIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);

  const getId = useCallback((a: IPremadeAudio) => a.id, []);
  const workspace = useMasterDetailState({
    items: filteredAudios,
    getId,
  });

  const selectedAudio = workspace.selectedItem;

  const totalPages = Math.max(1, Math.ceil(filteredAudios.length / LIST_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedAudios = useMemo(() => {
    const start = (safePage - 1) * LIST_PAGE_SIZE;
    return filteredAudios.slice(start, start + LIST_PAGE_SIZE);
  }, [filteredAudios, safePage]);

  if (!canViewPremade) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <AccessRestrictedState description="You do not have permission or the Premade Audios feature enabled for your organization to view or manage premade audio assets." />
      </div>
    );
  }

  const canManageRow = (audio: IPremadeAudio): boolean => {
    if (isSuperAdmin) return true;
    if (!canManagePremade) return false;
    if (activeOrgId) {
      return audio.organization_id === activeOrgId;
    }
    return (
      audio.organization_id === null &&
      Boolean(audio.created_by) &&
      personalOwnerIds.includes(audio.created_by as string)
    );
  };

  const canCreateInCurrentView =
    isSuperAdmin ||
    (canManagePremade &&
      (activeOrgId
        ? effectiveScopeTab === "org" || effectiveScopeTab === "all"
        : isPersonalUser));

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await refetch();
      notify.success("Premade audio inventory refreshed.");
    } catch {
      notify.error("Failed to refresh audio list.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSaveAudio = async (
    payload: {
      referenceText: string;
      announcementText: string;
      file: File | null;
      metadata?: { language?: string; voice?: string; speed?: string };
    },
    existingAudio?: IPremadeAudio
  ) => {
    if (existingAudio) {
      await handleUpdate(
        existingAudio.id,
        {
          referenceText: payload.referenceText,
          announcementText: payload.announcementText,
          file: payload.file,
          language: payload.metadata?.language,
          voice: payload.metadata?.voice,
          speed: payload.metadata?.speed,
        },
        existingAudio
      );
    } else {
      if (!payload.file) return;
      await handleUpload(payload.file, payload.referenceText, {
        announcementText: payload.announcementText,
        ...payload.metadata,
        createdBy: user?.user_id || user?.id,
        organizationId: targetCreateOrgId,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAudio) return;
    try {
      const deletedId = deletingAudio.id;
      await handleDelete(deletingAudio);
      if (workspace.selectedId === deletedId) {
        workspace.setSelectedId(null);
      }
      setDeletingAudio(null);
    } catch {
      // Error handled in hook
    }
  };

  const handleToggleAudioSelect = (id: string) => {
    setSelectedAudioIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllAudios = (checked: boolean) => {
    setSelectedAudioIds(checked ? filteredAudios.map((a) => a.id) : []);
  };

  const allSelected =
    filteredAudios.length > 0 &&
    filteredAudios.every((a) => selectedAudioIds.includes(a.id));

  const handleExportAudios = async () => {
    const targetAudios =
      selectedAudioIds.length > 0
        ? filteredAudios.filter((a) => selectedAudioIds.includes(a.id))
        : filteredAudios;

    if (targetAudios.length === 0) {
      notify.info("No premade audio records available to export.");
      return;
    }

    try {
      setIsExporting(true);
      setExportProgress("0%");

      const items: IExportAudioItem[] = targetAudios
        .filter((a) => Boolean(a.url))
        .map((a) => {
          const ext = a.file_name?.split(".").pop() || "mp3";
          const fallback = slugifyText(a.reference_text || "premade-audio");
          return {
            url: a.url,
            fileName: a.file_name || `${fallback}.${ext}`,
          };
        });

      const result = await exportAudiosToZip(
        items,
        `premade-audios-${Date.now()}.zip`,
        (p) => setExportProgress(`${p.percent}%`)
      );

      notify.success(`Exported ${result.count} premade audio files to ${result.zipName}`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to export premade audios.";
      notify.error(message);
    } finally {
      setIsExporting(false);
      setExportProgress("");
    }
  };

  const masterPanel = (
    <MasterListPanel
      title="Premade Audios"
      icon={<Volume2 />}
      count={filteredAudios.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search text, filename, language..."
      filters={
        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[effectiveScopeTab]}
          onValueChange={(vals) => {
            const val = vals[0];
            if (
              val === "all" ||
              val === "global" ||
              val === "org" ||
              val === "personal"
            ) {
              setScopeTab(val);
            }
          }}
          className="w-full"
          aria-label="Filter premade audios by scope"
        >
          {isSuperAdmin ? (
            <>
              <ToggleGroupItem value="global" className="flex-1 gap-1 text-xs">
                <Globe className="size-3.5" />
                Global
              </ToggleGroupItem>
              {activeOrgId && (
                <ToggleGroupItem value="org" className="flex-1 gap-1 text-xs">
                  <Building2 className="size-3.5" />
                  <span className="truncate">{activeOrgName}</span>
                </ToggleGroupItem>
              )}
              <ToggleGroupItem value="all" className="flex-1 gap-1 text-xs">
                <Layers className="size-3.5" />
                All
              </ToggleGroupItem>
            </>
          ) : activeOrgId ? (
            <>
              <ToggleGroupItem value="org" className="flex-1 gap-1 text-xs">
                <Building2 className="size-3.5" />
                <span className="truncate">{activeOrgName}</span>
              </ToggleGroupItem>
              <ToggleGroupItem value="global" className="flex-1 gap-1 text-xs">
                <Globe className="size-3.5" />
                Global
              </ToggleGroupItem>
              <ToggleGroupItem value="all" className="flex-1 gap-1 text-xs">
                <Layers className="size-3.5" />
                All
              </ToggleGroupItem>
            </>
          ) : (
            <>
              {canManagePremade && (
                <ToggleGroupItem value="personal" className="flex-1 gap-1 text-xs">
                  <UserIcon className="size-3.5" />
                  Mine
                </ToggleGroupItem>
              )}
              <ToggleGroupItem value="global" className="flex-1 gap-1 text-xs">
                <Globe className="size-3.5" />
                Global
              </ToggleGroupItem>
              {canManagePremade && (
                <ToggleGroupItem value="all" className="flex-1 gap-1 text-xs">
                  <Layers className="size-3.5" />
                  All
                </ToggleGroupItem>
              )}
            </>
          )}
        </ToggleGroup>
      }
      bulkActions={
        filteredAudios.length > 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(checked) => handleSelectAllAudios(Boolean(checked))}
                aria-label="Select all premade audios"
              />
              <span>
                {selectedAudioIds.length > 0
                  ? `${selectedAudioIds.length} selected`
                  : "Select all"}
              </span>
            </label>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={handleExportAudios}
              disabled={isExporting || isLoading || filteredAudios.length === 0}
            >
              {isExporting ? (
                <>
                  <Spinner data-icon="inline-start" />
                  <span className="tabular-nums">{exportProgress}</span>
                </>
              ) : (
                <>
                  <Download data-icon="inline-start" />
                  {selectedAudioIds.length > 0
                    ? `Export (${selectedAudioIds.length})`
                    : "Export ZIP"}
                </>
              )}
            </Button>
          </div>
        ) : undefined
      }
      headerActions={
        <>
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            aria-label="Refresh premade audios"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canCreateInCurrentView && (
            <Button type="button" size="sm" onClick={workspace.startCreate}>
              <Sparkles data-icon="inline-start" />
              Create
            </Button>
          )}
        </>
      }
      isLoading={isLoading}
      isEmpty={filteredAudios.length === 0}
      emptyIcon={<Volume2 className="size-5 text-muted-foreground" />}
      emptyTitle="No premade audios found"
      emptyDescription={
        searchTerm
          ? `No audio clips match "${searchTerm}".`
          : "Generate speech with Edge-TTS or upload pre-recorded announcement audio."
      }
      emptyAction={
        canCreateInCurrentView ? (
          <Button size="sm" onClick={workspace.startCreate}>
            <Sparkles data-icon="inline-start" />
            Generate / Upload Audio
          </Button>
        ) : undefined
      }
      footer={
        <MasterListPagination
          currentPage={safePage}
          totalPages={totalPages}
          totalItems={filteredAudios.length}
          pageSize={LIST_PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="audios"
        />
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {paginatedAudios.map((audio) => {
        const isPlaying = playingAudioUrl === audio.url;
        return (
          <MasterListItem
            key={audio.id}
            selected={workspace.mode !== "create" && workspace.selectedId === audio.id}
            onSelect={() => workspace.selectItem(audio.id)}
            checked={selectedAudioIds.includes(audio.id)}
            onCheckedChange={() => handleToggleAudioSelect(audio.id)}
            checkboxAriaLabel={`Select ${audio.reference_text}`}
            title={audio.reference_text}
            subtitle={audio.announcement_text || audio.file_name}
            trailing={
              <Button
                type="button"
                variant={isPlaying ? "primary" : "secondary"}
                size="icon-xs"
                onClick={() => playAudio(audio.url)}
                aria-label={isPlaying ? "Pause audio" : "Play audio"}
              >
                {isPlaying ? <Pause /> : <Play />}
              </Button>
            }
            meta={
              <>
                <Badge
                  variant={audio.organization_id ? "secondary" : "brand"}
                  className="text-[10px]"
                >
                  {audio.organization_id
                    ? audio.organization?.name || "Org"
                    : "Global"}
                </Badge>
                {audio.language && (
                  <Badge variant="outline" className="font-mono uppercase text-[10px]">
                    {audio.language}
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
    workspace.mode === "create" || workspace.mode === "edit" ? (
      <PremadeAudioStudioPanel
        audio={workspace.mode === "edit" ? selectedAudio : null}
        organizationId={targetCreateOrgId}
        createdBy={isPersonalUser ? personalCreatedBy : null}
        scopeLabel={targetScopeLabel}
        onCancel={workspace.cancelForm}
        onDirtyChange={workspace.setIsDirty}
        onSave={handleSaveAudio}
        onSaved={() => workspace.completeSave(selectedAudio?.id)}
      />
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!selectedAudio}
        emptyIcon={<Volume2 className="size-5 text-muted-foreground" />}
        emptyTitle="Select a premade audio"
        emptyDescription="Choose an announcement clip from the left list to play audio, review its script, or open the studio editor."
        emptyAction={
          canCreateInCurrentView ? (
            <Button size="sm" onClick={workspace.startCreate}>
              <Sparkles data-icon="inline-start" />
              Generate / Upload Audio
            </Button>
          ) : undefined
        }
        icon={<Volume2 />}
        title={selectedAudio?.reference_text}
        subtitle={
          selectedAudio
            ? `Created ${formatDate(selectedAudio.created_at)}`
            : undefined
        }
        badges={
          selectedAudio && (
            <>
              <Badge variant={selectedAudio.organization_id ? "secondary" : "brand"}>
                {selectedAudio.organization_id
                  ? selectedAudio.organization?.name || "Organization"
                  : "Global Library"}
              </Badge>
              {selectedAudio.language && (
                <Badge variant="outline" className="font-mono uppercase">
                  {selectedAudio.language}
                </Badge>
              )}
            </>
          )
        }
        actions={
          selectedAudio && (
            <>
              <Button
                type="button"
                variant={playingAudioUrl === selectedAudio.url ? "primary" : "secondary"}
                size="sm"
                onClick={() => playAudio(selectedAudio.url)}
              >
                {playingAudioUrl === selectedAudio.url ? (
                  <>
                    <Pause data-icon="inline-start" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play data-icon="inline-start" />
                    Play Audio
                  </>
                )}
              </Button>
              {canManageRow(selectedAudio) && (
                <>
                  <Button
                    variant="neutral"
                    size="sm"
                    onClick={() => workspace.startEdit(selectedAudio.id)}
                  >
                    <Pencil data-icon="inline-start" />
                    Edit
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeletingAudio(selectedAudio)}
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
        {selectedAudio && (
          <>
            <DetailMetricGrid
              items={[
                {
                  label: "Library Scope",
                  value: selectedAudio.organization_id
                    ? selectedAudio.organization?.name || "Organization"
                    : "Global Library",
                  caption: selectedAudio.organization_id
                    ? "Tenant-scoped asset"
                    : "Shared across organizations",
                  icon: selectedAudio.organization_id ? <Building2 /> : <Globe />,
                  tone: selectedAudio.organization_id ? "info" : "brand",
                },
                {
                  label: "Language",
                  value: (
                    <span className="font-mono uppercase">
                      {selectedAudio.language || "DEFAULT"}
                    </span>
                  ),
                  caption: "Voice locale",
                  icon: <Languages />,
                  tone: "info",
                },
                {
                  label: "Voice Engine",
                  value: selectedAudio.voice ? "Edge-TTS" : "Custom Upload",
                  caption: selectedAudio.voice || "Studio audio file",
                  icon: <Mic />,
                  tone: "brand",
                },
                {
                  label: "Speech Rate",
                  value: selectedAudio.speed || "Normal",
                  caption: `Created ${formatDate(selectedAudio.created_at)}`,
                  icon: <Gauge />,
                  tone: "success",
                },
              ]}
            />

            <DetailSection
              title="Announcement Script"
              description="Spoken text used for PIS / PAS announcements."
              icon={<Volume2 />}
              tone="brand"
            >
              <div className="flex flex-col gap-3.5 overflow-hidden rounded-xl border border-brand-border/70 bg-surface-tinted p-4">
                <p className="text-base font-medium leading-relaxed text-foreground">
                  &ldquo;
                  {selectedAudio.announcement_text || selectedAudio.reference_text}
                  &rdquo;
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                      <FileAudio className="size-3.5" />
                    </span>
                    <span className="truncate font-mono text-xs font-medium text-muted-foreground">
                      {selectedAudio.file_name}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant={
                      playingAudioUrl === selectedAudio.url ? "primary" : "secondary"
                    }
                    onClick={() => playAudio(selectedAudio.url)}
                  >
                    {playingAudioUrl === selectedAudio.url ? (
                      <>
                        <Pause data-icon="inline-start" />
                        Pause Preview
                      </>
                    ) : (
                      <>
                        <Play data-icon="inline-start" />
                        Listen Now
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </DetailSection>

            <DetailSection
              title="Audio File & Synthesis Metadata"
              description="Storage asset filename and TTS synthesis parameters."
              icon={<FileAudio />}
              tone="info"
            >
              <DetailFieldGrid columns={2}>
                <DetailFieldRow
                  label="File Name"
                  value={selectedAudio.file_name}
                  icon={<FileAudio />}
                  tone="info"
                  mono
                />
                <DetailFieldRow
                  label="Language"
                  value={selectedAudio.language?.toUpperCase() || "Default"}
                  icon={<Languages />}
                  tone="brand"
                />
                <DetailFieldRow
                  label="Voice Model"
                  value={selectedAudio.voice || "Custom Upload"}
                  icon={<Mic />}
                  mono
                />
                <DetailFieldRow
                  label="Speech Rate"
                  value={selectedAudio.speed || "Normal"}
                  icon={<Gauge />}
                  tone="success"
                />
                <DetailFieldRow
                  label="Created On"
                  value={formatDate(selectedAudio.created_at)}
                  icon={<Calendar />}
                />
                <DetailFieldRow
                  label="Scope"
                  icon={selectedAudio.organization_id ? <Building2 /> : <Globe />}
                  value={
                    selectedAudio.organization_id
                      ? selectedAudio.organization?.name || "Organization"
                      : "Global Repository"
                  }
                />
              </DetailFieldGrid>
            </DetailSection>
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

      <DeletePremadeAudioDialog
        audio={deletingAudio}
        open={Boolean(deletingAudio)}
        onOpenChange={(open) => !open && setDeletingAudio(null)}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}

export default PremadeAudiosPage;
