import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import type { IBusWithCameras } from "@/shared/types/bus";

interface DeleteBusDialogProps {
  bus: IBusWithCameras | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isDeleting: boolean;
  onConfirm: () => void;
}

export function DeleteBusDialog({
  bus,
  open,
  onOpenChange,
  isDeleting,
  onConfirm,
}: DeleteBusDialogProps) {
  if (!bus) return null;

  const cameraCount = bus.bus_cameras?.length || 0;

  return (
    <ConfirmAlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isDeleting) return;
        onOpenChange(next);
      }}
      tone="destructive"
      title="Delete Bus"
      description={
        <>
          This action cannot be undone. Are you sure you want to permanently remove bus{" "}
          <strong className="font-mono text-foreground">{bus.registration_number}</strong>
          {cameraCount > 0
            ? ` and its ${cameraCount} attached camera${cameraCount === 1 ? "" : "s"}`
            : ""}
          ?
        </>
      }
      confirmLabel="Delete Bus"
      loading={isDeleting}
      onConfirm={onConfirm}
    />
  );
}
