import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";

interface UnsavedChangesDialogProps {
  open: boolean;
  onConfirmDiscard: () => void;
  onCancel: () => void;
}

export function UnsavedChangesDialog({
  open,
  onConfirmDiscard,
  onCancel,
}: UnsavedChangesDialogProps) {
  return (
    <ConfirmAlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
      title="Discard unsaved changes?"
      description="You have unsaved edits in the workspace. Leaving now will discard your changes."
      confirmLabel="Discard Changes"
      cancelLabel="Keep Editing"
      tone="warning"
      onConfirm={onConfirmDiscard}
    />
  );
}
