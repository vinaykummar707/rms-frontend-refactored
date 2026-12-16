import { useState, useMemo, useEffect } from "react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionTooltip } from "@/components/common/ActionTooltip";
import { DataTablePagination } from "@/components/common/DataTablePagination";
import { EmptyState } from "@/components/common/StateFeedback";
import { INDIAN_LANGUAGES } from "@/features/stops/services/edgeTtsService";
import { formatDate } from "@/shared/utils/dateUtils";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import {
  Play,
  Download,
  Trash2,
  FileAudio,
  Languages,
  Pencil,
  Globe,
  Building2,
  User as UserIcon,
} from "lucide-react";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface PremadeAudiosTableProps {
  audios: IPremadeAudio[];
  isLoading: boolean;
  playingAudioUrl: string | null;
  onPlayAudio: (url: string) => void;
  onEdit?: (audio: IPremadeAudio) => void;
  onDelete: (audio: IPremadeAudio) => void;
  canManageAudio?: (audio: IPremadeAudio) => boolean;
  pageSize?: number;
  selectedAudioIds?: string[];
  onToggleSelect?: (id: string) => void;
  onSelectAll?: (checked: boolean) => void;
}

export function PremadeAudiosTable({
  audios,
  isLoading,
  playingAudioUrl,
  onPlayAudio,
  onEdit,
  onDelete,
  canManageAudio,
  pageSize: initialPageSize = 10,
  selectedAudioIds = [],
  onToggleSelect,
  onSelectAll,
}: PremadeAudiosTableProps) {
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [currentPage, setCurrentPage] = useState(1);

  const showSelection = Boolean(onToggleSelect);
  const allSelected =
    audios.length > 0 && audios.every((a) => selectedAudioIds.includes(a.id));

  const totalPages = Math.max(1, Math.ceil(audios.length / pageSize));

  useEffect(() => {
    setCurrentPage(1);
  }, [audios.length, pageSize]);

  const paginatedAudios = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return audios.slice(start, start + pageSize);
  }, [audios, currentPage, pageSize]);

  const handleDownload = (audio: IPremadeAudio) => {
    const link = document.createElement("a");
    link.href = audio.url;
    link.download = audio.file_name || "premade-audio.mp3";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="w-full rounded-xl border border-border bg-card shadow-surface overflow-hidden">
      <div className="relative w-full overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {showSelection && (
                <TableHead className="w-10 text-center">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(checked) => onSelectAll?.(Boolean(checked))}
                    aria-label="Select all premade audios"
                  />
                </TableHead>
              )}
              <TableHead className="w-12 text-center font-semibold text-xs text-foreground">
                #
              </TableHead>
              <TableHead className="min-w-[260px] font-semibold text-xs text-foreground">
                Reference Announcement Text
              </TableHead>
              <TableHead className="min-w-[140px] font-semibold text-xs text-foreground">
                Scope
              </TableHead>
              <TableHead className="w-[130px] min-w-[130px] text-center font-semibold text-xs text-foreground">
                Playback
              </TableHead>
              <TableHead className="min-w-[170px] font-semibold text-xs text-foreground">
                Voice & Language
              </TableHead>
              <TableHead className="min-w-[160px] font-semibold text-xs text-foreground">
                File Details
              </TableHead>
              <TableHead className="w-[160px] font-semibold text-xs text-foreground">
                Created
              </TableHead>
              <TableHead className="w-[130px] text-right pr-4 font-semibold text-xs text-foreground">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <TableRow key={idx} className="border-b border-border/50">
                  <TableCell className="w-12 text-center">
                    <Skeleton className="h-4 w-5 mx-auto rounded" />
                  </TableCell>
                  <TableCell className="min-w-[260px]">
                    <Skeleton className="h-4 w-3/4 rounded mb-1" />
                    <Skeleton className="h-3 w-1/2 rounded" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-20 rounded" />
                  </TableCell>
                  <TableCell className="text-center">
                    <Skeleton className="h-7 w-20 mx-auto rounded-md" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-28 rounded mb-1" />
                    <Skeleton className="h-3 w-16 rounded" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-28 rounded mb-1" />
                    <Skeleton className="h-3 w-16 rounded" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-24 rounded" />
                  </TableCell>
                  <TableCell className="text-right pr-4">
                    <Skeleton className="h-7 w-16 ml-auto rounded" />
                  </TableCell>
                </TableRow>
              ))
            ) : paginatedAudios.length === 0 ? (
              <TableRow>
                <TableCell colSpan={showSelection ? 9 : 8} className="p-6">
                  <EmptyState
                    icon={<FileAudio className="size-5 text-muted-foreground" />}
                    title="No premade audios found"
                    description="Synthesize or upload your first premade audio clip above."
                    className="border-none bg-transparent py-6"
                  />
                </TableCell>
              </TableRow>
            ) : (
              paginatedAudios.map((audio, idx) => {
                const serialNumber = (currentPage - 1) * pageSize + idx + 1;
                const isPlaying = playingAudioUrl === audio.url;
                const isPersonal = !audio.organization_id && Boolean(audio.created_by);
                const isGlobal = !audio.organization_id && !audio.created_by;
                const canManageRow = canManageAudio ? canManageAudio(audio) : true;
                const langConfig = INDIAN_LANGUAGES.find(
                  (l) => l.code === audio.language
                );
                const formatLabel =
                  audio.file_format?.includes("wav") || audio.file_name?.endsWith(".wav")
                    ? "WAV"
                    : "MP3";

                const isSelected = selectedAudioIds.includes(audio.id);

                return (
                  <TableRow key={audio.id} data-state={isSelected ? "selected" : undefined}>
                    {showSelection && (
                      <TableCell className="py-3 text-center">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => onToggleSelect?.(audio.id)}
                          aria-label={`Select audio ${audio.reference_text}`}
                        />
                      </TableCell>
                    )}
                    <TableCell className="py-3 text-center font-mono text-xs tabular-nums text-muted-foreground">
                      #{serialNumber}
                    </TableCell>

                    <TableCell className="min-w-[260px] py-3">
                      <div className="space-y-1">
                        <span
                          className="line-clamp-1 block text-xs font-semibold text-foreground"
                          title={audio.reference_text}
                        >
                          {audio.reference_text}
                        </span>
                        {audio.announcement_text && (
                          <p
                            className="line-clamp-2 w-[260px] rounded border border-border/50 bg-muted/40 px-2 py-0.5 text-xs text-muted-foreground italic"
                            title={audio.announcement_text}
                          >
                            "{audio.announcement_text}"
                          </p>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="min-w-[140px] py-3">
                      {isGlobal ? (
                        <Badge variant="brand">
                          <Globe data-icon="inline-start" />
                          <span>Global</span>
                        </Badge>
                      ) : isPersonal ? (
                        <Badge variant="secondary">
                          <UserIcon data-icon="inline-start" />
                          <span>Personal</span>
                        </Badge>
                      ) : (
                        <Badge
                          variant="secondary"
                          title={audio.organization?.name || "Organization"}
                        >
                          <Building2 data-icon="inline-start" />
                          <span className="max-w-[130px] truncate">
                            {audio.organization?.name || "Organization"}
                          </span>
                        </Badge>
                      )}
                    </TableCell>

                    <TableCell className="w-[130px] py-2 text-center">
                      <ActionTooltip
                        label={isPlaying ? "Stop playback" : "Play audio announcement"}
                        side="top"
                      >
                        <Button
                          type="button"
                          variant={isPlaying ? "primary" : "neutral"}
                          size="sm"
                          onClick={() => onPlayAudio(audio.url)}
                        >
                          {isPlaying ? (
                            <>
                              <span className="inline-block size-2 animate-ping rounded-full bg-current" />
                              <span>Playing</span>
                            </>
                          ) : (
                            <>
                              <Play data-icon="inline-start" className="fill-current" />
                              <span>Play</span>
                            </>
                          )}
                        </Button>
                      </ActionTooltip>
                    </TableCell>

                    <TableCell className="min-w-[170px] py-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary">
                            <Languages data-icon="inline-start" />
                            <span>{langConfig?.name || audio.language || "en-IN"}</span>
                          </Badge>
                          {audio.speed && (
                            <span className="font-mono text-xs tabular-nums text-muted-foreground">
                              {audio.speed}
                            </span>
                          )}
                        </div>
                        {audio.voice && (
                          <span
                            className="block max-w-[160px] truncate text-xs text-muted-foreground"
                            title={audio.voice}
                          >
                            {audio.voice}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="min-w-[160px] py-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="font-mono uppercase">
                            {formatLabel}
                          </Badge>
                          <span className="font-mono text-xs tabular-nums text-foreground">
                            {formatFileSize(audio.file_size)}
                          </span>
                        </div>
                        <span
                          className="block max-w-[150px] truncate text-xs text-muted-foreground"
                          title={audio.file_name}
                        >
                          {audio.file_name}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="w-[160px] py-3">
                      <span className="block text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                        {formatDate(audio.created_at)}
                      </span>
                    </TableCell>

                    <TableCell className="w-[130px] py-3 pr-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {onEdit && canManageRow && (
                          <ActionTooltip
                            label="Edit reference or announcement audio"
                            side="top"
                          >
                            <Button
                              type="button"
                              variant="secondary"
                              size="icon-xs"
                              onClick={() => onEdit(audio)}
                              aria-label={`Edit audio ${audio.reference_text}`}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                          </ActionTooltip>
                        )}

                        <ActionTooltip label="Download audio file" side="top">
                          <Button
                            type="button"
                            variant="secondary"
                            size="icon-xs"
                            onClick={() => handleDownload(audio)}
                            aria-label={`Download audio for ${audio.reference_text}`}
                          >
                            <Download className="size-3.5" />
                          </Button>
                        </ActionTooltip>

                        {canManageRow && (
                          <ActionTooltip label="Delete audio from storage & inventory" side="top">
                            <Button
                              type="button"
                              variant="destructive"
                              size="icon-xs"
                              onClick={() => onDelete(audio)}
                              aria-label={`Delete audio ${audio.reference_text}`}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </ActionTooltip>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {audios.length > 0 && (
        <DataTablePagination
          page={currentPage}
          pageSize={pageSize}
          totalItems={audios.length}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="premade audios"
        />
      )}
    </div>
  );
}

export default PremadeAudiosTable;
