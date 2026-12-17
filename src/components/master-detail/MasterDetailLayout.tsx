import type { ReactNode } from "react";
import { cn } from "cn";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { UnsavedChangesDialog } from "./UnsavedChangesDialog";

interface MasterDetailLayoutProps {
  master: ReactNode;
  detail: ReactNode;
  masterDefaultSize?: string;
  masterMinSize?: number | string;
  masterMaxSize?: string;
  detailMinSize?: number | string;
  unsavedDialogOpen?: boolean;
  onConfirmDiscard?: () => void;
  onDismissUnsaved?: () => void;
  className?: string;
}

/**
 * Viewport-locked desktop master-detail split workspace.
 * Fills the exact remaining height inside AppShell without page-level scrolling.
 */
export function MasterDetailLayout({
  master,
  detail,
  masterDefaultSize = "33%",
  masterMinSize = 310,
  masterMaxSize = "52%",
  detailMinSize = 480,
  unsavedDialogOpen = false,
  onConfirmDiscard,
  onDismissUnsaved,
  className,
}: MasterDetailLayoutProps) {
  return (
    <div
      className={cn(
        "flex h-full w-full min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-sunken p-(--page-padding)",
        className
      )}
    >
      <div className="flex h-full w-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-card shadow-elevated">
        <ResizablePanelGroup
          orientation="horizontal"
          className="h-full w-full min-h-0 min-w-0"
        >
          <ResizablePanel
            id="master-panel"
            defaultSize={masterDefaultSize}
            minSize={masterMinSize}
            maxSize={masterMaxSize}
            className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-card"
          >
            {master}
          </ResizablePanel>

          <ResizableHandle
            withHandle
            className="bg-border transition-colors hover:bg-ring active:bg-primary"
          />

          <ResizablePanel
            id="detail-panel"
            minSize={detailMinSize}
            className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background"
          >
            {detail}
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>

      {onConfirmDiscard && onDismissUnsaved && (
        <UnsavedChangesDialog
          open={unsavedDialogOpen}
          onConfirmDiscard={onConfirmDiscard}
          onCancel={onDismissUnsaved}
        />
      )}
    </div>
  );
}
