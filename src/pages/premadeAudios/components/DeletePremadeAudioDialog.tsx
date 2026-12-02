import { FileAudio } from "lucide-react";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface DeletePremadeAudioDialogProps {
  audio: IPremadeAudio | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isDeleting: boolean;
  onConfirm: () => Promise<void>;
}

export function DeletePremadeAudioDialog({
  audio,
  open,
  onOpenChange,
  isDeleting,
  onConfirm,
}: DeletePremadeAudioDialogProps) {
  if (!audio) return null;

  return (
    <ConfirmAlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isDeleting) return;
        onOpenChange(next);
      }}
      tone="destructive"
      title="Delete Premade Audio"
      description={
        <div className="space-y-3 text-left">
          <p>
            Are you sure you want to delete this audio asset? It will be permanently
            removed from storage and inventory:
          </p>
          <div className="space-y-1.5 rounded-lg border border-border bg-muted/40 p-3">
            <div className="flex items-start gap-1.5 text-sm font-semibold text-foreground">
              <FileAudio className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="line-clamp-2">"{audio.reference_text}"</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
              <span>{audio.file_name}</span>
              <span>•</span>
              <span>{formatFileSize(audio.file_size)}</span>
              {audio.language && (
                <>
                  <span>•</span>
                  <span className="uppercase">{audio.language}</span>
                </>
              )}
            </div>
          </div>
        </div>
      }
      confirmLabel="Delete Audio"
      loading={isDeleting}
      onConfirm={() => {
        void onConfirm();
      }}
    />
  );
}

export default DeletePremadeAudioDialog;
