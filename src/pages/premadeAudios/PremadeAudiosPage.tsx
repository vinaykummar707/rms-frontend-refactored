import { useState, useMemo } from "react";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import {
  usePremadeAudios,
  type PremadeAudioScopeFilter,
} from "@/features/premadeAudios/hooks/usePremadeAudios";
import { PremadeAudiosTable } from "./components/PremadeAudiosTable";
import { PremadeAudioStudioDialog } from "./components/PremadeAudioStudioDialog";
import { DeletePremadeAudioDialog } from "./components/DeletePremadeAudioDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import {
  Volume2,
  RefreshCw,
  Sparkles,
  Download,
  Globe,
  Building2,
  Layers,
  User as UserIcon,
} from "lucide-react";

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

  // Sync active scope tab when Master switches GlobalOrgSelector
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

  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [editingAudio, setEditingAudio] = useState<IPremadeAudio | null>(null);
  const [deletingAudio, setDeletingAudio] = useState<IPremadeAudio | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState("");

  // Access check via Central Registry
  if (!canViewPremade) {
    return (
      <AccessRestrictedState description="You do not have permission or the Premade Audios feature enabled for your organization to view or manage premade audio assets." />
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
      await handleDelete(deletingAudio);
      setDeletingAudio(null);
    } catch {
      // Error handled in hook
    }
  };

  const [selectedAudioIds, setSelectedAudioIds] = useState<string[]>([]);

  const handleToggleAudioSelect = (id: string) => {
    setSelectedAudioIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllAudios = (checked: boolean) => {
    setSelectedAudioIds(checked ? filteredAudios.map((a) => a.id) : []);
  };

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
      console.error("[PremadeAudiosPage] Export error:", err);
      const message =
        err instanceof Error ? err.message : "Failed to export premade audios.";
      notify.error(message);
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
        badge={
          <Badge variant="brand">
            {targetCreateOrgId
              ? activeOrgName
              : isPersonalUser
                ? "Personal & Global"
                : "Global Inventory"}
          </Badge>
        }
        description="Global and organization public address repository. Generate on-demand speech audio with Edge-TTS, upload custom audio files, and manage announcements."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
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
                  <span>
                    {selectedAudioIds.length > 0
                      ? `Export Audios (${selectedAudioIds.length})`
                      : "Export Audios"}
                  </span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="secondary"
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

            {canCreateInCurrentView && (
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
            )}
          </>
        }
      />

      {/* Action Toolbar & Scope Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={effectiveScopeTab}
          onValueChange={(val) => {
            if (
              val === "all" ||
              val === "global" ||
              val === "org" ||
              val === "personal"
            ) {
              setScopeTab(val);
            }
          }}
        >
          <TabsList>
            {isSuperAdmin ? (
              <>
                <TabsTrigger value="global" className="gap-1.5">
                  <Globe className="size-3.5" />
                  <span>Global (Master)</span>
                </TabsTrigger>
                {activeOrgId && (
                  <TabsTrigger value="org" className="gap-1.5">
                    <Building2 className="size-3.5" />
                    <span className="max-w-[160px] truncate">{activeOrgName}</span>
                  </TabsTrigger>
                )}
                <TabsTrigger value="all" className="gap-1.5">
                  <Layers className="size-3.5" />
                  <span>All</span>
                </TabsTrigger>
              </>
            ) : activeOrgId ? (
              <>
                <TabsTrigger value="org" className="gap-1.5">
                  <Building2 className="size-3.5" />
                  <span className="max-w-[180px] truncate">{activeOrgName}</span>
                </TabsTrigger>
                <TabsTrigger value="global" className="gap-1.5">
                  <Globe className="size-3.5" />
                  <span>Global Library</span>
                </TabsTrigger>
                <TabsTrigger value="all" className="gap-1.5">
                  <Layers className="size-3.5" />
                  <span>All</span>
                </TabsTrigger>
              </>
            ) : (
              <>
                {canManagePremade && (
                  <TabsTrigger value="personal" className="gap-1.5">
                    <UserIcon className="size-3.5" />
                    <span>My Audios</span>
                  </TabsTrigger>
                )}
                <TabsTrigger value="global" className="gap-1.5">
                  <Globe className="size-3.5" />
                  <span>Global Library</span>
                </TabsTrigger>
                {canManagePremade && (
                  <TabsTrigger value="all" className="gap-1.5">
                    <Layers className="size-3.5" />
                    <span>All</span>
                  </TabsTrigger>
                )}
              </>
            )}
          </TabsList>
        </Tabs>

        <SearchInput
          containerClassName="max-w-md w-full"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search by announcement text, filename, language, or org..."
        />
      </div>

      {/* Audios Table */}
      <PremadeAudiosTable
        audios={filteredAudios}
        isLoading={isLoading}
        playingAudioUrl={playingAudioUrl}
        onPlayAudio={playAudio}
        canManageAudio={canManageRow}
        selectedAudioIds={selectedAudioIds}
        onToggleSelect={handleToggleAudioSelect}
        onSelectAll={handleSelectAllAudios}
        onEdit={(audio) => {
          if (!canManageRow(audio)) return;
          setEditingAudio(audio);
          setIsStudioOpen(true);
        }}
        onDelete={(audio) => {
          if (!canManageRow(audio)) return;
          setDeletingAudio(audio);
        }}
      />

      {/* Audio Studio Dialog */}
      <PremadeAudioStudioDialog
        open={isStudioOpen}
        onOpenChange={(open) => {
          setIsStudioOpen(open);
          if (!open) setEditingAudio(null);
        }}
        audio={editingAudio}
        organizationId={targetCreateOrgId}
        createdBy={isPersonalUser ? personalCreatedBy : null}
        scopeLabel={targetScopeLabel}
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
