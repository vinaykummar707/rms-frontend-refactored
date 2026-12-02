import React, { useState, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import {
  Wifi,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Download,
  Trash2,
  RefreshCw,
  Cpu,
  FileCode,
  FileText,
  FileArchive,
  Clock,
  FileUp,
  X,
  Check,
} from "lucide-react";
import { saveAs } from "file-saver";
import { cn } from "cn";
import { useWifiTransferStore } from "../stores/useWifiTransferStore";
import type { ITransferFileItem } from "../types/wifiTransfer";

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export const WifiTransferDialog: React.FC = () => {
  const {
    isDialogOpen,
    closeDialog,
    pendingPackage,
    hardwareIp,
    setHardwareIp,
    hardwareStatus,
    isCheckingStatus,
    statusError,
    checkStatus,
    extractedFiles,
    extractedFolders,
    isExtracting,
    extractionError,
    setCustomZipFile,
    isUploading,
    retryingFilePath,
    uploadProgress,
    uploadBytesLoaded,
    uploadBytesTotal,
    uploadSuccess,
    uploadError,
    transferProgress,
    transferSummary,
    startUpload,
    retrySingleFile,
    retryFailedFiles,
    cancelTransfer,
    discardPackage,
    resetUploadState,
  } = useWifiTransferStore();

  const [inputIp, setInputIp] = useState<string>(hardwareIp);
  const [prevHardwareIp, setPrevHardwareIp] = useState<string>(hardwareIp);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync inputIp when hardwareIp changes from store
  if (hardwareIp !== prevHardwareIp) {
    setPrevHardwareIp(hardwareIp);
    setInputIp(hardwareIp);
  }

  const handleIpChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputIp(e.target.value);
  };

  const handleIpBlur = () => {
    setHardwareIp(inputIp);
  };

  const handlePing = () => {
    setHardwareIp(inputIp);
    checkStatus();
  };

  const handleDownloadBackup = () => {
    if (pendingPackage) {
      saveAs(pendingPackage.blob, pendingPackage.filename);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await setCustomZipFile(file);
      e.target.value = "";
    }
  };

  const handleStartUpload = async (e?: React.MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    await startUpload();
  };

  const handleClose = () => {
    if (isUploading) {
      cancelTransfer();
    }
    resetUploadState();
    closeDialog();
  };

  // Status counts for filter chips
  const counts = useMemo(() => {
    return {
      all: extractedFiles.length,
      pending: extractedFiles.filter((f) => f.status === "pending").length,
      transferring: extractedFiles.filter((f) => f.status === "transferring").length,
      saved: extractedFiles.filter((f) => f.status === "saved").length,
      failed: extractedFiles.filter((f) => f.status === "failed").length,
    };
  }, [extractedFiles]);

  // Failed files list (plus any file currently retrying so its progress stays visible until saved)
  const failedFiles = useMemo(() => {
    return extractedFiles.filter(
      (f) => f.status === "failed" || f.path === retryingFilePath
    );
  }, [extractedFiles, retryingFilePath]);

  const filteredFailedFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return failedFiles;
    return failedFiles.filter((f) => f.path.toLowerCase().includes(q));
  }, [failedFiles, searchQuery]);

  const totalExtractedBytes = useMemo(() => {
    return extractedFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
  }, [extractedFiles]);

  const hasFilesOrPackage = Boolean(pendingPackage || extractedFiles.length > 0);

  return (
    <Dialog
      open={isDialogOpen}
      onOpenChange={(open) => {
        if (!open && isUploading) return;
        if (!open) handleClose();
      }}
      disablePointerDismissal={true}
    >
      <DialogContent
        className="max-h-[92vh] overflow-y-auto sm:max-w-3xl"
        showCloseButton={!isUploading}
      >
        <input
          type="file"
          ref={fileInputRef}
          accept=".zip,application/zip"
          className="hidden"
          onChange={handleFileSelect}
        />

        {/* Dialog Header */}
        <DialogHeader className="border-b border-border pb-3">
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Wifi className="size-5" />
            </div>
            <div>
              <DialogTitle>Wi-Fi Transfer</DialogTitle>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          {/* Section 1: Microcontroller Hardware Connection */}
          <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="size-4 text-primary" />
                <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Bus Wi-Fi Hotspot Address
                </span>
              </div>
              {hardwareStatus ? (
                <Badge variant="success" className="gap-1.5">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
                    <span className="relative inline-flex size-2 rounded-full bg-current" />
                  </span>
                  Online ({hardwareStatus.device_id})
                </Badge>
              ) : (
                <Badge variant="warning">Offline</Badge>
              )}
            </div>

            {/* IP Input & Ping */}
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <Input
                  value={inputIp}
                  onChange={handleIpChange}
                  onBlur={handleIpBlur}
                  placeholder="192.168.4.1"
                  className="font-mono"
                  disabled={isUploading}
                  aria-label="Bus Wi-Fi Hotspot IP Address"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePing}
                disabled={isCheckingStatus || isUploading}
                className="shrink-0"
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={cn(isCheckingStatus && "animate-spin")}
                />
                Connect
              </Button>
            </div>

            {/* Hardware Status Details Grid */}
            {hardwareStatus && (
              <div className="grid grid-cols-2 gap-2 pt-0.5 text-xs sm:grid-cols-4">
                <div className="rounded-md border border-border/60 bg-muted/40 p-2">
                  <span className="block text-xs text-muted-foreground">Device ID</span>
                  <span className="block truncate font-semibold text-foreground">
                    {hardwareStatus.device_id}
                  </span>
                </div>
                <div className="rounded-md border border-border/60 bg-muted/40 p-2">
                  <span className="block text-xs text-muted-foreground">ESP Firmware</span>
                  <span className="block font-mono font-semibold text-foreground">
                    v{hardwareStatus.esp_firmware}
                  </span>
                </div>
                <div className="rounded-md border border-border/60 bg-muted/40 p-2">
                  <span className="block text-xs text-muted-foreground">STM32 Driver</span>
                  <span
                    className={cn(
                      "block font-semibold capitalize",
                      hardwareStatus.stm32_status === "ready" ||
                        hardwareStatus.stm32_status === "connected"
                        ? "text-success"
                        : "text-warning"
                    )}
                  >
                    {hardwareStatus.stm32_status}
                  </span>
                </div>
                <div className="rounded-md border border-border/60 bg-muted/40 p-2">
                  <span className="block text-xs text-muted-foreground">Storage Free</span>
                  <span className="block truncate font-semibold tabular-nums text-foreground">
                    {hardwareStatus.free_bytes !== undefined
                      ? formatBytes(hardwareStatus.free_bytes)
                      : "Ready"}
                  </span>
                </div>
              </div>
            )}

            {/* Status Error Notice */}
            {statusError && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Device unreachable ({statusError})</AlertTitle>
                <AlertDescription>
                  Connect your PC/device to the Device's Wi-Fi hotspot in network settings, then test connection.
                </AlertDescription>
              </Alert>
            )}
          </div>

          {/* Section 2: Overall Transfer Progress */}
          {(isUploading || uploadSuccess || uploadError || extractedFiles.length > 0) && (
            <div
              className={cn(
                "space-y-3 rounded-xl border p-4 transition-colors",
                uploadSuccess
                  ? "border-success/30 bg-success/5"
                  : isUploading
                    ? "border-primary/40 bg-primary/5 ring-1 ring-primary/20"
                    : uploadError && counts.failed > 0
                      ? "border-destructive/30 bg-destructive/5"
                      : "border-border bg-card"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <UploadCloud
                    className={cn(
                      "size-4 shrink-0",
                      isUploading
                        ? "animate-bounce text-primary"
                        : uploadSuccess
                          ? "text-success"
                          : "text-muted-foreground"
                    )}
                  />
                  <span className="text-xs font-semibold tracking-wider text-foreground uppercase">
                    Overall Transfer Progress
                  </span>
                  {pendingPackage?.filename && (
                    <Badge
                      variant="outline"
                      className="hidden max-w-[240px] truncate font-mono sm:inline-flex"
                      title={pendingPackage.filename}
                    >
                      {pendingPackage.filename}
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isUploading && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={cancelTransfer}
                      className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <X data-icon="inline-start" />
                      Cancel Transfer
                    </Button>
                  )}
                  <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                    {uploadProgress}%
                  </span>
                </div>
              </div>

              <Progress value={uploadProgress} className="h-2" />

              {/* Progress Summary Metrics */}
              <div className="grid grid-cols-2 gap-2 pt-0.5 text-xs sm:grid-cols-4">
                <div className="rounded-lg border border-border/60 bg-card/80 p-2">
                  <span className="block text-xs text-muted-foreground">Files Saved</span>
                  <span className="font-semibold tabular-nums text-success">
                    {counts.saved} of {counts.all}
                  </span>
                </div>
                <div className="rounded-lg border border-border/60 bg-card/80 p-2">
                  <span className="block text-xs text-muted-foreground">Failed Files</span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      counts.failed > 0 ? "text-destructive" : "text-muted-foreground"
                    )}
                  >
                    {counts.failed} file(s)
                  </span>
                </div>
                <div className="rounded-lg border border-border/60 bg-card/80 p-2">
                  <span className="block text-xs text-muted-foreground">Bytes Streamed</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {formatBytes(uploadBytesLoaded)} /{" "}
                    {formatBytes(uploadBytesTotal || totalExtractedBytes)}
                  </span>
                </div>
                <div className="rounded-lg border border-border/60 bg-card/80 p-2">
                  <span className="block text-xs text-muted-foreground">SD Target Folders</span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {extractedFolders.length} directory/ies
                  </span>
                </div>
              </div>

              {isUploading && transferProgress && (
                <div className="flex items-center justify-between border-t border-primary/15 pt-2 text-xs text-muted-foreground">
                  <span className="truncate pr-2">
                    <span className="font-medium text-foreground">Active:</span>{" "}
                    {transferProgress.statusMessage}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">
                    Chunk {transferProgress.currentChunkIndex}/
                    {transferProgress.currentTotalChunks}
                  </span>
                </div>
              )}

              {uploadSuccess && transferSummary && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-success/20 pt-2 text-xs text-success">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 shrink-0" />
                    All route files verified and saved to STM32 SD card in{" "}
                    <span className="tabular-nums">
                      {(transferSummary.durationMs / 1000).toFixed(1)}s
                    </span>
                  </span>
                  <span className="font-mono text-muted-foreground">
                    ID: {transferSummary.transferId}
                  </span>
                </div>
              )}

              {uploadError && !isUploading && counts.failed === 0 && (
                <div className="flex items-center gap-1.5 border-t border-destructive/20 pt-2 text-xs text-destructive">
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}
            </div>
          )}

          {/* Action Controls Section */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                title="Select a different export ZIP archive"
              >
                <FileUp data-icon="inline-start" />
                Choose ZIP
              </Button>

              {hasFilesOrPackage && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadBackup}
                    disabled={isUploading}
                    title="Save a backup copy to your computer"
                  >
                    <Download data-icon="inline-start" />
                    Download ZIP
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={discardPackage}
                    disabled={isUploading}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    title="Clear this package from offline storage"
                  >
                    <Trash2 data-icon="inline-start" />
                    Discard ZIP
                  </Button>
                </>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {counts.failed > 0 && !isUploading && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => retryFailedFiles()}
                  disabled={Boolean(retryingFilePath)}
                  className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <RefreshCw data-icon="inline-start" />
                  <span className="tabular-nums">Retry Failed ({counts.failed})</span>
                </Button>
              )}

              {!uploadSuccess ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={handleStartUpload}
                  disabled={!hasFilesOrPackage || isUploading || isExtracting}
                >
                  <UploadCloud data-icon="inline-start" />
                  <span className="tabular-nums">
                    {isUploading
                      ? `Streaming (${uploadProgress}%)`
                      : counts.failed > 0
                        ? "Restart Transfer"
                        : "Upload to Device"}
                  </span>
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={handleClose}>
                  Done
                </Button>
              )}
            </div>
          </div>

          {isExtracting && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-6 text-xs text-muted-foreground">
              <Spinner className="text-primary" />
              <span>Extracting ZIP archive in browser and preparing chunk streams...</span>
            </div>
          )}

          {!isExtracting && extractionError && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Extraction Failed</AlertTitle>
              <AlertDescription>{extractionError}</AlertDescription>
            </Alert>
          )}

          {/* Section 3: Failed Files List */}
          {!hasFilesOrPackage && !isExtracting && !extractionError ? (
            <EmptyState
              icon={<FileArchive className="size-5 text-muted-foreground" />}
              title="No Route Package Queued"
              description="Export routes from the Routes page or choose an exported ZIP archive from your computer to stream to the Device."
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileUp data-icon="inline-start" />
                  Select Route ZIP Archive
                </Button>
              }
            />
          ) : (
            failedFiles.length > 0 && (
              <div className="space-y-3 rounded-xl border border-destructive/30 bg-card p-4">
                <div className="flex flex-col justify-between gap-2.5 border-b border-border pb-2 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="size-4 shrink-0 text-destructive" />
                    <span className="text-xs font-semibold tracking-wider text-destructive uppercase tabular-nums">
                      Failed Files ({failedFiles.length})
                    </span>
                  </div>

                  {failedFiles.length > 1 && (
                    <SearchInput
                      containerClassName="sm:w-56"
                      placeholder="Search failed paths..."
                      value={searchQuery}
                      onChange={setSearchQuery}
                      className="h-8 text-xs"
                    />
                  )}
                </div>

                {filteredFailedFiles.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    No failed files match the search query.
                  </div>
                ) : (
                  <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1.5">
                    {filteredFailedFiles.map((file) => (
                      <FileCard
                        key={file.path}
                        file={file}
                        isUploading={isUploading}
                        isRetrying={retryingFilePath === file.path}
                        onRetry={() => retrySingleFile(file.path)}
                        onCancel={() => cancelTransfer()}
                      />
                    ))}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

// ============================================================================
// Individual File Card Component
// ============================================================================

interface FileCardProps {
  file: ITransferFileItem;
  isUploading: boolean;
  isRetrying: boolean;
  onRetry: () => void;
  onCancel: () => void;
}

const FileCard: React.FC<FileCardProps> = ({
  file,
  isUploading,
  isRetrying,
  onRetry,
  onCancel,
}) => {
  const filePercent = useMemo(() => {
    if (file.status === "saved") return 100;
    if (file.status === "pending") return 0;
    if (file.sizeBytes <= 0) return 0;
    const loaded = file.bytesLoaded ?? file.chunksSent * 512;
    return Math.min(100, Math.round((loaded * 100) / file.sizeBytes));
  }, [file]);

  const isBinary = file.path.endsWith(".bin") || file.path.endsWith(".mbin");

  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border p-3.5 text-xs transition-colors",
        file.status === "transferring"
          ? "border-primary/40 bg-primary/5 ring-1 ring-primary/20"
          : file.status === "saved"
            ? "border-success/25 bg-card hover:border-success/40"
            : file.status === "failed"
              ? "border-destructive/30 bg-destructive/5"
              : "border-border bg-card hover:border-border/80"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 truncate">
          <div
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-lg",
              file.status === "saved"
                ? "bg-success/10 text-success"
                : file.status === "failed"
                  ? "bg-destructive/10 text-destructive"
                  : file.status === "transferring"
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground"
            )}
          >
            {isBinary ? <FileCode className="size-3.5" /> : <FileText className="size-3.5" />}
          </div>

          <div className="flex min-w-0 items-center gap-1.5 truncate">
            <span
              className="block truncate font-mono font-semibold text-foreground"
              title={`/${file.path}`}
            >
              /{file.path}
            </span>
            <span className="shrink-0 font-sans text-xs tabular-nums text-muted-foreground">
              ({formatBytes(file.sizeBytes)})
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {file.status === "saved" && (
            <Badge variant="success">
              <Check data-icon="inline-start" /> Saved
            </Badge>
          )}

          {file.status === "transferring" && (
            <div className="flex items-center gap-1.5">
              <Badge variant="info" className="tabular-nums">
                <RefreshCw data-icon="inline-start" className="animate-spin" />
                {filePercent}%
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onCancel}
                className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                title="Cancel ongoing transfer"
              >
                <X data-icon="inline-start" /> Cancel
              </Button>
            </div>
          )}

          {file.status === "failed" && (
            <div className="flex items-center gap-1.5">
              <Badge variant="destructive">
                <AlertCircle data-icon="inline-start" /> Failed
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onRetry}
                disabled={isUploading || isRetrying}
                className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                title={`Retry transferring /${file.path}`}
              >
                <RefreshCw
                  data-icon="inline-start"
                  className={cn(isRetrying && "animate-spin")}
                />
                {isRetrying ? "Retrying..." : "Retry"}
              </Button>
            </div>
          )}

          {file.status === "pending" && (
            <Badge variant="secondary">
              <Clock data-icon="inline-start" /> Queued
            </Badge>
          )}
        </div>
      </div>

      <Progress
        value={filePercent}
        className={cn(
          "h-1.5",
          file.status === "saved" && "[&_[data-slot=progress-indicator]]:bg-success",
          file.status === "failed" && "[&_[data-slot=progress-indicator]]:bg-destructive"
        )}
      />

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">
          {file.status === "saved" ? (
            <span>All {file.chunksTotal} chunk(s) confirmed written</span>
          ) : file.status === "transferring" ? (
            <span>
              Chunk {file.chunksSent} of {file.chunksTotal} (
              {formatBytes(file.bytesLoaded || 0)} / {formatBytes(file.sizeBytes)})
            </span>
          ) : (
            <span>Expected chunks: {file.chunksTotal} (512 B)</span>
          )}
        </span>

        {file.status === "failed" ? (
          <span className="truncate pl-2 font-medium text-destructive" title={file.error}>
            {file.error || "STM32 FatFs write failure"}
          </span>
        ) : file.status === "saved" ? (
          <span className="flex items-center gap-1 font-medium text-success">
            <CheckCircle2 className="size-3.5" /> Confirmed on STM32 FatFs SD card
          </span>
        ) : file.status === "transferring" ? (
          <span className="text-primary italic">Streaming chunk to STM32 UART...</span>
        ) : (
          <span>Waiting in queue...</span>
        )}
      </div>
    </div>
  );
};
