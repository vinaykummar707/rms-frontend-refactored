import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import type { IStopWithAudio } from "@/shared/types/stop";

interface DeleteStopDialogProps {
  stop: IStopWithAudio | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isDeleting: boolean;
  onConfirm: () => void;
}

export function DeleteStopDialog({
  stop,
  open,
  onOpenChange,
  isDeleting,
  onConfirm,
}: DeleteStopDialogProps) {
  if (!stop) return null;

  return (
    <ConfirmAlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isDeleting) return;
        onOpenChange(next);
      }}
      tone="destructive"
      title="Delete Stop"
      description={
        <>
          This action cannot be undone. Are you sure you want to permanently delete stop{" "}
          <strong className="text-foreground">"{stop.name}"</strong>? This will also
          remove any associated public address audio files.
        </>
      }
      confirmLabel="Delete Stop"
      loading={isDeleting}
      onConfirm={onConfirm}
    />
  );
}
