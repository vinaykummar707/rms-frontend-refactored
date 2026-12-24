import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  STOP_PICKER_DIRECTIONS,
  StopLocationPickerBody,
  type StopLocationPickerProps,
} from "./StopLocationPickerInline";

export function StopLocationPickerDialog(props: StopLocationPickerProps) {
  const { label } = STOP_PICKER_DIRECTIONS[props.direction];

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      disablePointerDismissal
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-7">
          <DialogTitle>Pick {label} location</DialogTitle>
          <DialogDescription>
            Pan or zoom the map to place the center pin on the correct side of
            the road.
          </DialogDescription>
        </DialogHeader>

        <StopLocationPickerBody
          {...props}
          mapHeightClassName="h-[clamp(13rem,47dvh,25rem)]"
          renderActions={({ confirm, cancel, canConfirm, label: actionLabel }) => (
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={cancel}>
                Cancel
              </Button>
              <Button type="button" onClick={confirm} disabled={!canConfirm}>
                Confirm {actionLabel} location
              </Button>
            </DialogFooter>
          )}
        />
      </DialogContent>
    </Dialog>
  );
}
