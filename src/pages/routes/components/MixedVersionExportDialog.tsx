import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export interface MixedVersionExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MixedVersionExportDialog({
  open,
  onOpenChange,
}: MixedVersionExportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
              <AlertTriangle className="size-5" />
            </div>
            <div>
              <DialogTitle>Mixed Route Versions</DialogTitle>
              <DialogDescription>
                Cannot export V1 and V2 together
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>You have selected both V1 and V2 routes.</AlertTitle>
          <AlertDescription>
            Hardware export packages only support either V1 or V2 routes at one time.
            Please use the version filter tab or refine your selection to export routes
            of the same version.
          </AlertDescription>
        </Alert>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Understood</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default MixedVersionExportDialog;
