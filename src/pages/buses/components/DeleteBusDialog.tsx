import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isDeleting) return;
        onOpenChange(next);
      }}
      disablePointerDismissal={true}
    >
      <DialogContent className="sm:max-w-md p-6">
        <DialogHeader>
          <div className="h-10 w-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-2">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <DialogTitle className="text-base font-bold">Delete Bus</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground space-y-2 pt-1">
            <span>
              This action cannot be undone. Are you sure you want to permanently remove bus{" "}
              <strong className="text-foreground font-mono">
                {bus.registration_number}
              </strong>
              {cameraCount > 0
                ? ` and its ${cameraCount} attached camera${cameraCount === 1 ? "" : "s"}`
                : ""}
              ?
            </span>
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="pt-4 border-t border-border">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isDeleting}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={onConfirm}
            disabled={isDeleting}
            className="text-xs font-semibold gap-1.5"
          >
            {isDeleting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Deleting...
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                Delete Bus
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
