import { useCallback, useMemo, useState } from "react";
import { cn } from "cn";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { useStageAudios } from "@/features/stageAudios/hooks/useStageAudios";
import { StageAudioStudioPanel } from "./components/StageAudioStudioPanel";
import { DeleteStageAudioDialog } from "./components/DeleteStageAudioDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
import {
  DetailMetricGrid,
  DetailSection,
  DetailWorkspacePanel,
  MasterDetailLayout,
  MasterListItem,
  MasterListPanel,
  useMasterDetailState,
} from "@/components/master-detail";
import { notify } from "@/core/notifications/notificationService";
import {
  exportAudiosToZip,
  type IExportAudioItem,
} from "@/shared/utils/audioExport";
import type { ILanguageOption } from "@/features/stops/services/edgeTtsService";
import {
  STAGE_TYPES,
  type IStageAudio,
  type IStageMatrixRow,
  type StageType,
} from "@/shared/types/stageAudio";
import {
  Radio,
  RefreshCw,
  Download,
  Languages,
  Play,
  Pause,
  Plus,
  Pencil,
  Trash2,
  FileAudio,
  CheckCircle2,
  Mic,
  Gauge,
} from "lucide-react";

const STAGE_CARD_STYLE: Record<
  StageType,
  { border: string; header: string; icon: string }
> = {
  current_stop: {
    border: "border-info/35",
    header: "bg-linear-to-r from-info-subtle/60 via-info-subtle/20 to-card",
    icon: "border-info/35 bg-info-subtle text-info-subtle-foreground",
  },
  next_stop: {
    border: "border-success/35",
    header: "bg-linear-to-r from-success-subtle/60 via-success-subtle/20 to-card",
    icon: "border-success/35 bg-success-subtle text-success-subtle-foreground",
  },
  arriving_stop: {
    border: "border-warning/35",
    header: "bg-linear-to-r from-warning-subtle/60 via-warning-subtle/20 to-card",
    icon: "border-warning/35 bg-warning-subtle text-warning-subtle-foreground",
  },
};

export function StageAudiosPage() {
  const { user: loggedInUser, can } = useAccess();
  const canViewStageAudios = can(PERMISSIONS.STAGE_AUDIOS_VIEW);
  const canManageStageAudios = can(PERMISSIONS.STAGE_AUDIOS_MANAGE);

  const {
    matrixRows,
    stageAudios,
    isLoading,
    refetch,
    playingAudioUrl,
    togglePlayAudio,
    handleCreate,
    handleUpdate,
    handleDelete,
  } = useStageAudios();

  const [searchQuery, setSearchQuery] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState("");
  const [selectedLanguageCodes, setSelectedLanguageCodes] = useState<string[]>([]);

  // Active slot editing context
  const [targetStageType, setTargetStageType] = useState<StageType | null>(null);
  const [editingAudio, setEditingAudio] = useState<IStageAudio | null>(null);

  // Destructive delete confirmation
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingAudio, setDeletingAudio] = useState<IStageAudio | null>(null);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return matrixRows;
    return matrixRows.filter(
      (r) =>
        r.language.name.toLowerCase().includes(q) ||
        r.language.nativeName.toLowerCase().includes(q) ||
        r.language.code.toLowerCase().includes(q)
    );
  }, [matrixRows, searchQuery]);

  const getId = useCallback((row: IStageMatrixRow) => row.language.code, []);
  const workspace = useMasterDetailState({
    items: filteredRows,
    getId,
  });

  const selectedRow = workspace.selectedItem;

  const handleOpenAdd = (language: ILanguageOption, stageType: StageType) => {
    workspace.runWithUnsavedGuard(() => {
      workspace.setSelectedId(language.code);
      setEditingAudio(null);
      setTargetStageType(stageType);
      workspace.setMode("create");
      workspace.setIsDirty(false);
    });
  };

  const handleOpenEdit = (audio: IStageAudio, language: ILanguageOption) => {
    workspace.runWithUnsavedGuard(() => {
      workspace.setSelectedId(language.code);
      setEditingAudio(audio);
      setTargetStageType(audio.stage_type);
      workspace.setMode("edit");
      workspace.setIsDirty(false);
    });
  };

  const handleOpenDelete = (audio: IStageAudio) => {
    setDeletingAudio(audio);
    setDeleteOpen(true);
  };

  const handleStudioSave = async (
    payload: {
      language: string;
      stageType: StageType;
      referenceText: string;
      announcementText: string;
      file: File | null;
      metadata?: { voice?: string; speed?: string };
    },
    existingAudio?: IStageAudio
  ) => {
    if (existingAudio) {
      await handleUpdate(
        existingAudio.id,
        {
          referenceText: payload.referenceText,
          announcementText: payload.announcementText,
          file: payload.file,
          language: payload.language,
          stageType: payload.stageType,
          voice: payload.metadata?.voice,
          speed: payload.metadata?.speed,
        },
        existingAudio
      );
    } else {
      if (!payload.file) {
        throw new Error("Audio file is required to save stage announcement.");
      }
      await handleCreate(
        payload.file,
        payload.language,
        payload.stageType,
        payload.referenceText,
        {
          announcementText: payload.announcementText,
          voice: payload.metadata?.voice,
          speed: payload.metadata?.speed,
          createdBy: loggedInUser?.user_id,
        }
      );
    }
  };

  const handleToggleLanguageSelect = (code: string) => {
    setSelectedLanguageCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const handleSelectAllLanguages = (checked: boolean) => {
    setSelectedLanguageCodes(
      checked ? filteredRows.map((r) => r.language.code) : []
    );
  };

  const allSelected =
    filteredRows.length > 0 &&
    filteredRows.every((r) => selectedLanguageCodes.includes(r.language.code));

  const handleExportAudios = async () => {
    const targetAudios =
      selectedLanguageCodes.length > 0
        ? stageAudios.filter((a) => selectedLanguageCodes.includes(a.language))
        : stageAudios;

    if (targetAudios.length === 0) {
      notify.info("No stage audios configured to export.");
      return;
    }

    try {
      setIsExporting(true);
      setExportProgress("0%");

      const items: IExportAudioItem[] = targetAudios
        .filter((a) => Boolean(a.url))
        .map((a) => ({
          url: a.url,
          fileName: a.file_name,
          folder: a.language,
        }));

      const result = await exportAudiosToZip(
        items,
        `stage-audios-${Date.now()}.zip`,
        (p) => setExportProgress(`${p.percent}%`)
      );

      notify.success(`Exported ${result.count} stage audio files to ${result.zipName}`);
    } catch (err: unknown) {
      notify.error(
        err instanceof Error ? err.message : "Failed to export stage audios."
      );
    } finally {
      setIsExporting(false);
      setExportProgress("");
    }
  };

  if (!canViewStageAudios) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <AccessRestrictedState description="The Stage Audios inventory is strictly reserved for Navitronix Super Administrators (Master). You do not have permission to view or manage global stage audio assets." />
      </div>
    );
  }

  const masterPanel = (
    <MasterListPanel
      title="Stage Audios"
      icon={<Radio />}
      count={stageAudios.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search language name or code..."
      bulkActions={
        filteredRows.length > 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-2 text-muted-foreground select-none">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(checked) => handleSelectAllLanguages(Boolean(checked))}
                aria-label="Select all languages"
              />
              <span>
                {selectedLanguageCodes.length > 0
                  ? `${selectedLanguageCodes.length} selected`
                  : "Select all"}
              </span>
            </label>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={handleExportAudios}
              disabled={isExporting || isLoading || stageAudios.length === 0}
            >
              {isExporting ? (
                <>
                  <Spinner data-icon="inline-start" />
                  <span className="tabular-nums">{exportProgress}</span>
                </>
              ) : (
                <>
                  <Download data-icon="inline-start" />
                  {selectedLanguageCodes.length > 0
                    ? `Export (${selectedLanguageCodes.length})`
                    : "Export ZIP"}
                </>
              )}
            </Button>
          </div>
        ) : undefined
      }
      headerActions={
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          onClick={() => refetch()}
          disabled={isLoading}
          aria-label="Refresh stage audios"
          title="Refresh"
        >
          <RefreshCw className={cn(isLoading && "animate-spin")} />
        </Button>
      }
      isLoading={isLoading}
      isEmpty={filteredRows.length === 0}
      emptyIcon={<Languages className="size-5 text-muted-foreground" />}
      emptyTitle="No matching languages found"
      emptyDescription={`No languages match "${searchQuery}".`}
      onListKeyDown={workspace.handleListKeyDown}
    >
      {filteredRows.map((row) => {
        const configuredInRow = Object.values(row.cells).filter(Boolean).length;
        return (
          <MasterListItem
            key={row.language.code}
            selected={workspace.selectedId === row.language.code}
            onSelect={() => {
              setEditingAudio(null);
              setTargetStageType(null);
              workspace.selectItem(row.language.code);
            }}
            checked={selectedLanguageCodes.includes(row.language.code)}
            onCheckedChange={() => handleToggleLanguageSelect(row.language.code)}
            checkboxAriaLabel={`Select ${row.language.name}`}
            leading={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle font-mono text-xs font-bold uppercase text-brand-subtle-foreground">
                {row.language.code}
              </span>
            }
            title={row.language.name}
            subtitle={row.language.nativeName}
            trailing={
              <Badge
                variant={configuredInRow === 3 ? "success" : "outline"}
                className="tabular-nums text-[10px]"
              >
                {configuredInRow} / 3
              </Badge>
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel =
    (workspace.mode === "create" || workspace.mode === "edit") &&
    selectedRow &&
    targetStageType ? (
      <StageAudioStudioPanel
        targetLanguage={selectedRow.language}
        targetStageType={targetStageType}
        audio={workspace.mode === "edit" ? editingAudio : null}
        onCancel={() => {
          workspace.cancelForm();
        }}
        onDirtyChange={workspace.setIsDirty}
        onSave={handleStudioSave}
        onSaved={() => {
          setEditingAudio(null);
          setTargetStageType(null);
          workspace.completeSave(selectedRow.language.code);
        }}
      />
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!selectedRow}
        emptyIcon={<Languages className="size-5 text-muted-foreground" />}
        emptyTitle="Select a language"
        emptyDescription="Choose an Indian language from the left list to manage its Current Stop, Next Stop, and Arriving Stop audio announcements."
        icon={<Languages />}
        title={selectedRow?.language.name}
        subtitle={
          selectedRow
            ? `${selectedRow.language.nativeName} · Waypoint Stage Announcements`
            : undefined
        }
        badges={
          selectedRow && (
            <>
              <Badge variant="brand" className="font-mono uppercase">
                {selectedRow.language.code}
              </Badge>
              <Badge
                variant={
                  Object.values(selectedRow.cells).filter(Boolean).length === 3
                    ? "success"
                    : "secondary"
                }
                className="tabular-nums"
              >
                {Object.values(selectedRow.cells).filter(Boolean).length} / 3 Configured
              </Badge>
            </>
          )
        }
      >
        {selectedRow && (() => {
          const configuredCount = Object.values(selectedRow.cells).filter(Boolean).length;

          return (
            <>
              <DetailMetricGrid
                items={[
                  {
                    label: "Language Code",
                    value: (
                      <span className="font-mono uppercase">
                        {selectedRow.language.code}
                      </span>
                    ),
                    caption: selectedRow.language.name,
                    icon: <Languages />,
                    tone: "brand",
                  },
                  {
                    label: "Native Script",
                    value: selectedRow.language.nativeName,
                    caption: "Regional speech locale",
                    icon: <Radio />,
                    tone: "info",
                  },
                  {
                    label: "Stage Coverage",
                    value: `${configuredCount} / 3`,
                    caption:
                      configuredCount === 3
                        ? "All announcement stages ready"
                        : `${3 - configuredCount} stage(s) pending`,
                    icon: <CheckCircle2 />,
                    tone: configuredCount === 3 ? "success" : "warning",
                  },
                ]}
              />

              <DetailSection
                title="Waypoint Announcement Stages"
                description="Leading audio clips played before the stop name for each transit stage."
                icon={<Radio />}
                tone="brand"
              >
                <div className="flex flex-col gap-3.5">
                  {STAGE_TYPES.map((stage) => {
                    const cellAudio = selectedRow.cells[stage.type];
                    const isPlaying = Boolean(
                      cellAudio && playingAudioUrl === cellAudio.url
                    );
                    const stageStyle = STAGE_CARD_STYLE[stage.type];

                    return (
                      <div
                        key={stage.type}
                        className={cn(
                          "flex flex-col overflow-hidden rounded-xl border bg-card shadow-2xs transition-colors",
                          cellAudio ? stageStyle.border : "border-border/80"
                        )}
                      >
                        <div
                          className={cn(
                            "flex flex-wrap items-center justify-between gap-3 border-b border-border/75 px-4 py-3",
                            stageStyle.header
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={cn(
                                "flex size-8 shrink-0 items-center justify-center rounded-lg border shadow-2xs",
                                stageStyle.icon
                              )}
                            >
                              <Radio className="size-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="text-sm font-semibold text-foreground">
                                  {stage.label}
                                </h4>
                                <Badge variant="outline" className={stage.color}>
                                  {stage.shortLabel}
                                </Badge>
                                <Badge
                                  variant={cellAudio ? "success" : "secondary"}
                                  className="text-[10px]"
                                >
                                  {cellAudio ? "Configured" : "Not Set"}
                                </Badge>
                              </div>
                              <p className="truncate text-xs text-muted-foreground">
                                {stage.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {cellAudio ? (
                              <>
                                <Button
                                  type="button"
                                  variant={isPlaying ? "primary" : "secondary"}
                                  size="xs"
                                  onClick={() => togglePlayAudio(cellAudio.url)}
                                >
                                  {isPlaying ? (
                                    <>
                                      <Pause data-icon="inline-start" />
                                      Pause
                                    </>
                                  ) : (
                                    <>
                                      <Play data-icon="inline-start" />
                                      Play
                                    </>
                                  )}
                                </Button>
                                {canManageStageAudios && (
                                  <>
                                    <Button
                                      type="button"
                                      variant="neutral"
                                      size="xs"
                                      onClick={() =>
                                        handleOpenEdit(cellAudio, selectedRow.language)
                                      }
                                    >
                                      <Pencil data-icon="inline-start" />
                                      Edit
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="destructive"
                                      size="xs"
                                      onClick={() => handleOpenDelete(cellAudio)}
                                    >
                                      <Trash2 data-icon="inline-start" />
                                      Delete
                                    </Button>
                                  </>
                                )}
                              </>
                            ) : (
                              canManageStageAudios && (
                                <Button
                                  type="button"
                                  size="xs"
                                  onClick={() =>
                                    handleOpenAdd(selectedRow.language, stage.type)
                                  }
                                >
                                  <Plus data-icon="inline-start" />
                                  Configure Clip
                                </Button>
                              )
                            )}
                          </div>
                        </div>

                        <div className="p-4">
                          {cellAudio ? (
                            <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
                              <p className="text-sm font-semibold leading-relaxed text-foreground">
                                &ldquo;
                                {cellAudio.announcement_text || cellAudio.reference_text}
                                &rdquo;
                              </p>
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <Badge variant="secondary" className="font-mono text-[11px]">
                                  <FileAudio data-icon="inline-start" />
                                  {cellAudio.file_name}
                                </Badge>
                                {cellAudio.voice && (
                                  <Badge variant="outline" className="font-mono text-[11px]">
                                    <Mic data-icon="inline-start" />
                                    {cellAudio.voice}
                                  </Badge>
                                )}
                                {cellAudio.speed && (
                                  <Badge variant="info" className="text-[11px]">
                                    <Gauge data-icon="inline-start" />
                                    Speed: {cellAudio.speed}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-dashed border-border/80 bg-surface-sunken/40 p-3.5">
                              <p className="text-xs text-muted-foreground">
                                No announcement clip configured yet for {stage.label} in{" "}
                                {selectedRow.language.name}.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </DetailSection>
            </>
          );
        })()}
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

      <DeleteStageAudioDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        audio={deletingAudio}
        onConfirmDelete={handleDelete}
      />
    </>
  );
}

export default StageAudiosPage;
