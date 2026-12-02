import React, { useEffect } from "react";
import { Wifi, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { useWifiTransferStore } from "../stores/useWifiTransferStore";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export const WifiTransferStatusBadge: React.FC<{ className?: string }> = ({
  className,
}) => {
  const { pendingPackage, openDialog, loadPendingPackage, isUploading, uploadProgress } =
    useWifiTransferStore();

  useEffect(() => {
    loadPendingPackage();
  }, [loadPendingPackage]);

  const hasPackage = Boolean(pendingPackage);

  return (
    <Button
      variant={isUploading ? "default" : hasPackage ? "default" : "outline"}
      size="sm"
      onClick={openDialog}
      className={cn(
        "gap-2 font-medium",
        isUploading && "animate-pulse",
        !isUploading &&
          hasPackage &&
          "bg-success text-success-foreground hover:bg-success/90",
        !isUploading && !hasPackage && "text-muted-foreground hover:text-foreground",
        className
      )}
      title={
        isUploading
          ? `Transfer in progress (${uploadProgress}%). Click to view details.`
          : hasPackage
            ? `Route package (${formatBytes(pendingPackage?.sizeBytes || 0)}) ready in local storage. Click to transfer to Signboard.`
            : "Open Signboard Wi-Fi Transfer panel"
      }
    >
      {isUploading ? (
        <>
          <RefreshCw data-icon="inline-start" className="animate-spin" />
          <span className="tabular-nums">Streaming ({uploadProgress}%)</span>
        </>
      ) : hasPackage ? (
        <>
          <span className="relative flex size-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-current" />
          </span>
          <Wifi data-icon="inline-start" />
          <span className="tabular-nums">
            WIFI Transfer ({formatBytes(pendingPackage?.sizeBytes || 0)})
          </span>
        </>
      ) : (
        <>
          <Wifi data-icon="inline-start" />
          <span>Wi-Fi Transfer</span>
        </>
      )}
    </Button>
  );
};
