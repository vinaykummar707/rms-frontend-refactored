import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";

interface DeleteSelectedStopsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedCount: number;
  depotName?: string;
  isDeleting: boolean;
  onConfirm: () => void;
}

export function DeleteSelectedStopsDialog({
  open,
  onOpenChange,
  selectedCount,
  depotName,
  isDeleting,
  onConfirm,
}: DeleteSelectedStopsDialogProps) {
  return (
    <ConfirmAlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isDeleting) return;
        onOpenChange(next);
      }}
      tone="destructive"
      title="Delete Selected Stops"
      description={
        <>
          This action cannot be undone. Are you sure you want to permanently delete{" "}
          <strong className="text-foreground">
            {selectedCount} selected stop{selectedCount > 1 ? "s" : ""}
          </strong>
          {depotName ? (
            <>
              {" "}
              belonging to depot <strong className="text-foreground">{depotName}</strong>
            </>
          ) : null}
          ? This will also remove any associated public address audio files.
        </>
      }
      confirmLabel={`Delete (${selectedCount}) Stops`}
      loading={isDeleting}
      onConfirm={onConfirm}
    />
  );
}
