import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ActionTooltip } from "@/components/common/ActionTooltip";
import type { ILanguageOption } from "@/features/stops/services/edgeTtsService";
import type { IStageAudio, StageType } from "@/shared/types/stageAudio";
import { Play, Pause, Plus, Pencil, Trash2 } from "lucide-react";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface StageAudioCellProps {
  language: ILanguageOption;
  stageType: StageType;
  audio: IStageAudio | null;
  isPlaying: boolean;
  canManage?: boolean;
  onPlay: (url: string) => void;
  onAdd: (language: ILanguageOption, stageType: StageType) => void;
  onEdit: (audio: IStageAudio, language: ILanguageOption) => void;
  onDelete: (audio: IStageAudio) => void;
}

export function StageAudioCell({
  language,
  stageType,
  audio,
  isPlaying,
  canManage = true,
  onPlay,
  onAdd,
  onEdit,
  onDelete,
}: StageAudioCellProps) {
  if (!audio) {
    return (
      <div className="flex h-full min-h-[105px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-brand-border/60 bg-surface-tinted/45 p-3 transition-colors hover:bg-surface-tinted/80">
        <span className="text-center text-xs font-medium text-muted-foreground">
          Not configured
        </span>
        {canManage && (
          <Button
            type="button"
            size="sm"
            variant="soft"
            onClick={() => onAdd(language, stageType)}
          >
            <Plus data-icon="inline-start" />
            <span>Add Audio</span>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-[105px] flex-col justify-between rounded-xl border border-border bg-card p-3 shadow-2xs transition-colors hover:border-brand-border">
      <div className="flex items-start gap-2.5">
        <ActionTooltip
          label={isPlaying ? "Stop audio preview" : "Play announcement preview"}
          side="top"
        >
          <Button
            type="button"
            size="icon"
            variant={isPlaying ? "default" : "soft"}
            className={cn("shrink-0", isPlaying && "ring-2 ring-ring/40")}
            onClick={() => onPlay(audio.url)}
            aria-label={isPlaying ? "Stop audio preview" : "Play announcement preview"}
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </Button>
        </ActionTooltip>

        <div className="min-w-0 flex-1 space-y-1">
          <p
            className="line-clamp-1 truncate text-xs font-semibold text-foreground"
            title={audio.reference_text}
          >
            {audio.reference_text}
          </p>
          <p
            className="line-clamp-2 rounded border border-border/60 bg-surface-sunken/80 px-2 py-0.5 text-xs leading-snug text-muted-foreground italic"
            title={audio.announcement_text}
          >
            "{audio.announcement_text}"
          </p>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-border/50 pt-2">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <Badge variant="outline" className="shrink-0 text-muted-foreground tabular-nums">
            {formatFileSize(audio.file_size)}
          </Badge>
          {audio.speed && (
            <Badge
              variant="outline"
              className="shrink-0 font-mono text-muted-foreground tabular-nums"
            >
              {audio.speed}
            </Badge>
          )}
        </div>

        {canManage && (
          <div className="flex shrink-0 items-center gap-1">
            <ActionTooltip label="Edit / Regenerate audio" side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => onEdit(audio, language)}
                aria-label={`Edit audio ${audio.reference_text}`}
              >
                <Pencil className="size-3.5" />
              </Button>
            </ActionTooltip>

            <ActionTooltip label="Delete audio" side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onDelete(audio)}
                aria-label={`Delete audio ${audio.reference_text}`}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </ActionTooltip>
          </div>
        )}
      </div>
    </div>
  );
}

export default StageAudioCell;
