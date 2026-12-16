import { useState } from "react";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { useStageAudios } from "@/features/stageAudios/hooks/useStageAudios";
import { StageAudiosMatrixTable } from "./components/StageAudiosMatrixTable";
import { StageAudioStudioDialog } from "./components/StageAudioStudioDialog";
import { DeleteStageAudioDialog } from "./components/DeleteStageAudioDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
import { notify } from "@/core/notifications/notificationService";
import {
  exportAudiosToZip,
  type IExportAudioItem,
} from "@/shared/utils/audioExport";
import type { ILanguageOption } from "@/features/stops/services/edgeTtsService";
import type { IStageAudio, StageType } from "@/shared/types/stageAudio";
import { Radio, RefreshCw, Download } from "lucide-react";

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

  // Dialog states
  const [studioOpen, setStudioOpen] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState<ILanguageOption | null>(null);
  const [targetStageType, setTargetStageType] = useState<StageType | null>(null);
  const [editingAudio, setEditingAudio] = useState<IStageAudio | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingAudio, setDeletingAudio] = useState<IStageAudio | null>(null);

  // Trigger Add Audio
  const handleOpenAdd = (language: ILanguageOption, stageType: StageType) => {
    setEditingAudio(null);
    setTargetLanguage(language);
    setTargetStageType(stageType);
    setStudioOpen(true);
  };

  // Trigger Edit Audio
  const handleOpenEdit = (audio: IStageAudio, language: ILanguageOption) => {
    setEditingAudio(audio);
    setTargetLanguage(language);
    setTargetStageType(audio.stage_type);
    setStudioOpen(true);
  };

  // Trigger Delete Audio
  const handleOpenDelete = (audio: IStageAudio) => {
    setDeletingAudio(audio);
    setDeleteOpen(true);
  };

  // Studio Save / Update Handler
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

  const [selectedLanguageCodes, setSelectedLanguageCodes] = useState<string[]>([]);

  const handleToggleLanguageSelect = (code: string) => {
    setSelectedLanguageCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const handleSelectAllLanguages = (checked: boolean) => {
    setSelectedLanguageCodes(checked ? matrixRows.map((r) => r.language.code) : []);
  };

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
    } catch (err: any) {
      console.error("[StageAudiosPage] Export error:", err);
      notify.error(err.message || "Failed to export stage audios.");
    } finally {
      setIsExporting(false);
      setExportProgress("");
    }
  };

  // Guard via Central Access Registry
  if (!canViewStageAudios) {
    return (
      <AccessRestrictedState description="The Stage Audios inventory is strictly reserved for Navitronix Super Administrators (Master). You do not have permission to view or manage global stage audio assets." />
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Stage Audios"
        icon={<Radio />}
        count={stageAudios.length}
        badge={<Badge variant="brand">Waypoint Announcements</Badge>}
        description="Automated waypoint stage announcement matrix (Current Stop, Next Stop, Arriving Stop) across 11 Indian languages."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleExportAudios}
              disabled={isExporting || isLoading || stageAudios.length === 0}
              title="Download all stage audios as a ZIP archive"
            >
              {isExporting ? (
                <>
                  <Spinner data-icon="inline-start" />
                  <span className="tabular-nums">Exporting ({exportProgress})...</span>
                </>
              ) : (
                <>
                  <Download data-icon="inline-start" />
                  <span>
                    {selectedLanguageCodes.length > 0
                      ? `Export Audios (${selectedLanguageCodes.length})`
                      : "Export Audios"}
                  </span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => refetch()}
              disabled={isLoading}
            >
              <RefreshCw
                data-icon="inline-start"
                className={isLoading ? "animate-spin" : ""}
              />
              <span>Refresh</span>
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          containerClassName="max-w-md"
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search by language name or code..."
        />
      </div>

      <StageAudiosMatrixTable
        rows={matrixRows}
        isLoading={isLoading}
        searchQuery={searchQuery}
        playingAudioUrl={playingAudioUrl}
        canManage={canManageStageAudios}
        onPlay={togglePlayAudio}
        onAdd={handleOpenAdd}
        onEdit={handleOpenEdit}
        onDelete={handleOpenDelete}
        selectedLanguageCodes={selectedLanguageCodes}
        onToggleSelect={handleToggleLanguageSelect}
        onSelectAll={handleSelectAllLanguages}
      />

      <StageAudioStudioDialog
        open={studioOpen}
        onOpenChange={setStudioOpen}
        targetLanguage={targetLanguage}
        targetStageType={targetStageType}
        audio={editingAudio}
        onSave={handleStudioSave}
      />

      <DeleteStageAudioDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        audio={deletingAudio}
        onConfirmDelete={handleDelete}
      />
    </PageContainer>
  );
}

export default StageAudiosPage;
