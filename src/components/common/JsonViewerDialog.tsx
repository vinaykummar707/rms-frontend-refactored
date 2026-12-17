import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Copy, Check, Code2 } from "lucide-react";
import { notify } from "@/core/notifications/notificationService";

interface JsonViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  data: unknown;
}

export const JsonViewerDialog: React.FC<JsonViewerDialogProps> = ({
  open,
  onOpenChange,
  title = "Route Configuration JSON",
  data,
}) => {
  const [copied, setCopied] = useState(false);

  const formattedJson = React.useMemo(() => {
    try {
      return JSON.stringify(data, null, 2);
    } catch {
      return String(data);
    }
  }, [data]);

  const handleCopy = () => {
    navigator.clipboard.writeText(formattedJson);
    setCopied(true);
    notify.success("JSON copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-3xl">
        <DialogHeader className="flex-row items-start justify-between gap-4 pr-8">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Code2 className="size-4 text-brand-text" />
              <DialogTitle>{title}</DialogTitle>
            </div>
            <DialogDescription>
              Raw route configuration payload inspected for simulator and hardware export.
            </DialogDescription>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="text-success" data-icon="inline-start" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy data-icon="inline-start" />
                <span>Copy JSON</span>
              </>
            )}
          </Button>
        </DialogHeader>

        <div className="max-h-[480px] overflow-auto rounded-lg border border-border bg-muted/40 p-4 font-mono text-xs">
          <pre className="whitespace-pre-wrap break-all text-foreground select-all">
            {formattedJson}
          </pre>
        </div>

        <DialogFooter>
          <Button type="button" variant="neutral" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default JsonViewerDialog;
