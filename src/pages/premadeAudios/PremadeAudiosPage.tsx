import { useState } from "react";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { usePremadeAudios } from "@/features/premadeAudios/hooks/usePremadeAudios";
import { PremadeAudiosTable } from "./components/PremadeAudiosTable";
import { PremadeAudioStudioDialog } from "./components/PremadeAudioStudioDialog";
import { DeletePremadeAudioDialog } from "./components/DeletePremadeAudioDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
import { notify } from "@/core/notifications/notificationService";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import {
  exportAudiosToZip,
  type IExportAudioItem,
} from "@/shared/utils/audioExport";
import { slugifyText } from "@/features/premadeAudios/services/premadeAudioService";
import { Volume2, RefreshCw, Sparkles, Download } from "lucide-react";

export function PremadeAudiosPage() {
  const { can } = useAccess();
  const canViewPremade = can(PERMISSIONS.PREMADE_AUDIOS_VIEW);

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
  } = usePremadeAudios();

  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [editingAudio, setEditingAudio] = useState<IPremadeAudio | null>(null);
  const [deletingAudio, setDeletingAudio] = useState<IPremadeAudio | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState("");

  // Access check via Central Registry
  if (!canViewPremade) {
    return (
      <AccessRestrictedState description="The Premade Audios repository is strictly reserved for Navitronix Super Administrators (Master). You do not have permission to view or manage global audio assets." />
    );
  }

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
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAudio) return;
    try {
      await handleDelete(deletingAudio);
      setDeletingAudio(null);
    } catch {
      // Error handled in hook
    }
  };

  const handleExportAudios = async () => {
    if (filteredAudios.length === 0) {
      notify.info("No premade audio records available to export.");
      return;
    }

    try {
      setIsExporting(true);
      setExportProgress("0%");

      const items: IExportAudioItem[] = filteredAudios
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
    } catch (err: any) {
      console.error("[PremadeAudiosPage] Export error:", err);
      notify.error(err.message || "Failed to export premade audios.");
    } finally {
      setIsExporting(false);
      setExportProgress("");
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Premade Audios"
        icon={<Volume2 />}
        count={filteredAudios.length}
        badge={<Badge variant="brand">Audio Inventory</Badge>}
        description="Centralized public address repository. Generate on-demand speech audio with Edge-TTS, upload master audio files, and manage transit announcements."
        actions={
          <>
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={handleExportAudios}
              disabled={isExporting || isLoading || filteredAudios.length === 0}
              title="Download all premade audios as a ZIP archive"
            >
              {isExporting ? (
                <>
                  <Spinner data-icon="inline-start" />
                  <span className="tabular-nums">Exporting ({exportProgress})...</span>
                </>
              ) : (
                <>
                  <Download data-icon="inline-start" />
                  <span>Export Audios</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing || isLoading}
            >
              <RefreshCw
                data-icon="inline-start"
                className={isRefreshing ? "animate-spin" : ""}
              />
              <span>Refresh</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingAudio(null);
                setIsStudioOpen(true);
              }}
            >
              <Sparkles data-icon="inline-start" />
              <span>Generate / Upload Audio</span>
            </Button>
          </>
        }
      />

      {/* Action Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          containerClassName="max-w-md"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search by announcement text, filename, or language..."
        />
      </div>

      {/* Audios Table */}
      <PremadeAudiosTable
        audios={filteredAudios}
        isLoading={isLoading}
        playingAudioUrl={playingAudioUrl}
        onPlayAudio={playAudio}
        onEdit={(audio) => {
          setEditingAudio(audio);
          setIsStudioOpen(true);
        }}
        onDelete={(audio) => setDeletingAudio(audio)}
      />

      {/* Audio Studio Dialog */}
      <PremadeAudioStudioDialog
        open={isStudioOpen}
        onOpenChange={(open) => {
          setIsStudioOpen(open);
          if (!open) setEditingAudio(null);
        }}
        audio={editingAudio}
        onSave={handleSaveAudio}
      />

      {/* Delete Confirmation Modal */}
      <DeletePremadeAudioDialog
        audio={deletingAudio}
        open={Boolean(deletingAudio)}
        onOpenChange={(open) => !open && setDeletingAudio(null)}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
      />
    </PageContainer>
  );
}

export default PremadeAudiosPage;
