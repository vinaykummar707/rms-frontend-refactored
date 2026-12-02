import { useState, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { IStageAudio } from "@/shared/types/stageAudio";
import { STAGE_TYPES } from "@/shared/types/stageAudio";
import {
  AlertTriangle,
  Play,
  Pause,
  Trash2,
  FileAudio,
} from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface DeleteStageAudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  audio: IStageAudio | null;
  onConfirmDelete: (audio: IStageAudio) => Promise<void>;
}

export function DeleteStageAudioDialog({
  open,
  onOpenChange,
  audio,
  onConfirmDelete,
}: DeleteStageAudioDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!open) {
      if (audioRef.current) audioRef.current.pause();
      setIsPlaying(false);
      setIsDeleting(false);
    }
  }, [open]);

  if (!audio) return null;

  const stageMeta = STAGE_TYPES.find((s) => s.type === audio.stage_type);

  const togglePlay = () => {
    if (!audioRef.current) {
      audioRef.current = new Audio(audio.url);
      audioRef.current.onended = () => setIsPlaying(false);
      audioRef.current.onerror = () => setIsPlaying(false);
    }

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.src = audio.url;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      await onConfirmDelete(audio);
      onOpenChange(false);
    } catch (err) {
      console.error("[DeleteStageAudioDialog] Error:", err);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isDeleting) return;
        onOpenChange(next);
      }}
      disablePointerDismissal={true}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <AlertTriangle className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-destructive">Delete Stage Audio</DialogTitle>
              <DialogDescription>
                This action permanently removes the audio file from storage and inventory.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 text-xs">
          <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground">
                {audio.reference_text}
              </span>
              <Badge variant="outline" className={stageMeta?.color || ""}>
                {stageMeta?.label || audio.stage_type}
              </Badge>
            </div>

            {audio.announcement_text && (
              <p className="rounded border border-border/50 bg-muted/40 p-2 text-xs text-muted-foreground italic">
                "{audio.announcement_text}"
              </p>
            )}

            <div className="flex items-center justify-between border-t border-border/50 pt-1.5 text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <FileAudio className="size-3.5" />
                <span className="font-mono">{audio.file_name}</span>
              </div>
              <span className="tabular-nums">{formatFileSize(audio.file_size)}</span>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2">
            <span className="text-muted-foreground">Preview audio before deleting:</span>
            <Button
              type="button"
              variant={isPlaying ? "default" : "outline"}
              size="sm"
              onClick={togglePlay}
            >
              {isPlaying ? (
                <>
                  <Pause data-icon="inline-start" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play data-icon="inline-start" />
                  <span>Play</span>
                </>
              )}
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleDelete}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Spinner data-icon="inline-start" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 data-icon="inline-start" />
                <span>Delete Permanently</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default DeleteStageAudioDialog;
