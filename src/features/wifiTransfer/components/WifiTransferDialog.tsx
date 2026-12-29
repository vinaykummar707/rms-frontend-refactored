import React, { useState, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
  FileCode,
  FileText,
  FileArchive,
  Clock,
  FileUp,
  FolderUp,
  X,
  Check,
} from "lucide-react";
import { saveAs } from "file-saver";
import { cn } from "cn";
import { useWifiTransferStore } from "../stores/useWifiTransferStore";
import type { ITransferFileItem } from "../types/wifiTransfer";
import {
  extractRouteIdFromPath,
  findConflictingRouteIds,
} from "../services/wifiTransferService";
import {
  HardwareConnectionSection,
  formatHardwareBytes,
} from "./HardwareConnectionSection";

export const WifiTransferDialog: React.FC = () => {
  const {
    isDialogOpen,
    closeDialog,
    pendingPackage,
    customSourceName,
    strippedPackagePrefix,
    authRequired,
    hardwareStatus,
    routesOnDevice,
    skippedRoutes,
    toggleSkipRoute,
    extractedFiles,
    extractedFolders,
    isExtracting,
    extractionError,
    setCustomZipFile,
    setCustomFolderFiles,
    isUploading,
    retryingFilePath,
    uploadProgress,
    uploadBytesLoaded,
    uploadBytesTotal,
    uploadSuccess,
    uploadError,
    transferProgress,
    transferSummary,
    transferLogs,
    startUpload,
    retrySingleFile,
    retryFailedFiles,
    cancelTransfer,
    discardPackage,
    resetUploadState,
  } = useWifiTransferStore();

  const [searchQuery, setSearchQuery] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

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

  const handleFolderSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await setCustomFolderFiles(files);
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

  const conflictingRoutes = useMemo(
    () => findConflictingRouteIds(extractedFiles, routesOnDevice),
    [extractedFiles, routesOnDevice]
  );

  const skipSet = useMemo(
    () => new Set(skippedRoutes.map((r) => r.toLowerCase())),
    [skippedRoutes]
  );

  const activeFiles = useMemo(() => {
    if (skipSet.size === 0) return extractedFiles;
    return extractedFiles.filter(
      (f) => !skipSet.has(extractRouteIdFromPath(f.path).toLowerCase())
    );
  }, [extractedFiles, skipSet]);

  const counts = useMemo(() => {
    return {
      all: activeFiles.length,
      pending: activeFiles.filter((f) => f.status === "pending").length,
      transferring: activeFiles.filter((f) => f.status === "transferring").length,
      saved: activeFiles.filter((f) => f.status === "saved").length,
      failed: activeFiles.filter((f) => f.status === "failed").length,
    };
  }, [activeFiles]);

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

  const totalExtractedBytes = useMemo(
    () => activeFiles.reduce((sum, f) => sum + f.sizeBytes, 0),
    [activeFiles]
  );

  const topDestinations = useMemo(() => {
    const tops = new Set<string>();
    for (const f of activeFiles) {
      tops.add(f.path.includes("/") ? `${f.path.split("/")[0]}/` : f.path);
    }
    return Array.from(tops);
  }, [activeFiles]);

  const hasFilesOrPackage = Boolean(pendingPackage || extractedFiles.length > 0);
  const sourceLabel = pendingPackage?.filename || customSourceName || "";

  // Hardware readiness blockers
  const readinessBlockReason = useMemo(() => {
    if (authRequired) {
      return "Enter the PAS admin PIN above to unlock the device before transferring.";
    }
    if (!hardwareStatus) return null;
    if (hardwareStatus.storage_status === "not_mounted") {
      return "STM32 SD card is not mounted. Insert an SD card into the PAS before uploading.";
    }
    if (
      hardwareStatus.stm32_status === "flashing" ||
      hardwareStatus.stm32_status === "bootloader"
    ) {
      return `STM32 is currently in ${hardwareStatus.stm32_status} mode and cannot receive route files.`;
    }
    if (hardwareStatus.stm32_status === "not_connected" || hardwareStatus.stm32_status === "offline") {
      return "STM32 is not answering over UART. Check the PAS connection.";
    }
    if (
      typeof hardwareStatus.free_bytes === "number" &&
      totalExtractedBytes > 0 &&
      hardwareStatus.free_bytes < totalExtractedBytes
    ) {
      return `Insufficient SD card space (${formatHardwareBytes(hardwareStatus.free_bytes)} free, ${formatHardwareBytes(totalExtractedBytes)} needed).`;
    }
    return null;
  }, [authRequired, hardwareStatus, totalExtractedBytes]);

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
        <input
          type="file"
          ref={folderInputRef}
          // @ts-expect-error webkitdirectory is a non-standard attribute supported by Chromium/WebKit
          webkitdirectory=""
          multiple
          className="hidden"
          onChange={handleFolderSelect}
        />

        {/* Dialog Header */}
        <DialogHeader className="border-b border-border pb-3">
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-brand-text">
              <Wifi className="size-5" />
            </div>
            <div>
              <DialogTitle>Wi-Fi Route Transfer</DialogTitle>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          {/* Section 1: Microcontroller Connection & Auth */}
          <HardwareConnectionSection disabled={isUploading} />

          {/* Readiness Warning */}
          {readinessBlockReason && !authRequired && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Hardware Not Ready</AlertTitle>
              <AlertDescription>{readinessBlockReason}</AlertDescription>
            </Alert>
          )}

          {/* Overwrite Check for Existing Routes on PAS SD Card */}
          {conflictingRoutes.length > 0 && !isUploading && !uploadSuccess && (
            <div className="space-y-2 rounded-xl border border-warning/40 bg-warning/5 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Existing routes detected on PAS SD card ({conflictingRoutes.length})
                </span>
                <span className="text-muted-foreground">
                  Checked routes will be overwritten
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {conflictingRoutes.map((routeId) => {
                  const willOverwrite = !skipSet.has(routeId.toLowerCase());
                  return (
                    <label
                      key={routeId}
                      className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 font-mono"
                    >
                      <Checkbox
                        checked={willOverwrite}
                        onCheckedChange={() => toggleSkipRoute(routeId)}
                      />
                      <span>{routeId}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 2: Overall Transfer Progress */}
          {(isUploading || uploadSuccess || uploadError || extractedFiles.length > 0) && (
            <div
              className={cn(
                "space-y-3 rounded-xl border p-4 transition-colors",
                uploadSuccess
                  ? "border-success/30 bg-success/5"
                  : isUploading
                    ? "border-primary/40 bg-primary/5 ring-1 ring-primary/20"
                    : uploadError || counts.failed > 0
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
                        ? "animate-bounce text-brand-text"
                        : uploadSuccess
                          ? "text-success"
                          : "text-muted-foreground"
                    )}
                  />
                  <span className="text-xs font-semibold tracking-wider text-foreground uppercase">
                    Overall Transfer Progress
                  </span>
                  {sourceLabel && (
                    <Badge
                      variant="outline"
                      className="hidden max-w-[240px] truncate font-mono sm:inline-flex"
                      title={sourceLabel}
                    >
                      {sourceLabel}
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isUploading && (
                    <Button
                      type="button"
                      variant="neutral"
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

              {strippedPackagePrefix && (
                <p className="text-xs text-muted-foreground">
                  Package folder <code className="font-mono">{strippedPackagePrefix}/</code>{" "}
                  unwrapped to SD root.
                </p>
              )}

              {topDestinations.length > 0 && !isUploading && !uploadSuccess && (
                <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  <span>SD targets:</span>
                  {topDestinations.slice(0, 12).map((t) => (
                    <Badge key={t} variant="secondary" className="font-mono text-[11px]">
                      {t}
                    </Badge>
                  ))}
                  {topDestinations.length > 12 && (
                    <span>+{topDestinations.length - 12} more</span>
                  )}
                </div>
              )}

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
                    {formatHardwareBytes(uploadBytesLoaded)} /{" "}
                    {formatHardwareBytes(uploadBytesTotal || totalExtractedBytes)}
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
                    Batch #{transferProgress.currentChunkIndex || 1}
                    {transferProgress.linkBaud
                      ? ` · ${transferProgress.linkBaud} baud`
                      : ""}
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
                    {transferSummary.linkBaud ? (
                      <span className="font-mono text-muted-foreground">
                        ({transferSummary.linkBaud} baud)
                      </span>
                    ) : null}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    ID: {transferSummary.transferId}
                  </span>
                </div>
              )}

              {uploadError && !isUploading && (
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
                variant="neutral"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                title="Select a different export ZIP archive"
              >
                <FileUp data-icon="inline-start" />
                Choose ZIP
              </Button>

              <Button
                type="button"
                variant="neutral"
                size="sm"
                onClick={() => folderInputRef.current?.click()}
                disabled={isUploading}
                title="Select a route or package folder directly"
              >
                <FolderUp data-icon="inline-start" />
                Choose Folder
              </Button>

              {hasFilesOrPackage && (
                <>
                  {pendingPackage && (
                    <Button
                      type="button"
                      variant="neutral"
                      size="sm"
                      onClick={handleDownloadBackup}
                      disabled={isUploading}
                      title="Save a backup copy to your computer"
                    >
                      <Download data-icon="inline-start" />
                      Download ZIP
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={discardPackage}
                    disabled={isUploading}
                    title="Clear this package from offline storage"
                  >
                    <Trash2 data-icon="inline-start" />
                    Discard
                  </Button>
                </>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {counts.failed > 0 && !isUploading && (
                <Button
                  type="button"
                  variant="neutral"
                  size="sm"
                  onClick={() => retryFailedFiles()}
                  disabled={Boolean(retryingFilePath) || Boolean(readinessBlockReason)}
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
                  disabled={
                    !hasFilesOrPackage ||
                    isUploading ||
                    isExtracting ||
                    activeFiles.length === 0 ||
                    Boolean(readinessBlockReason)
                  }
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
              <Spinner className="text-brand-text" />
              <span>Preparing route files and computing CRC-32 checksums...</span>
            </div>
          )}

          {!isExtracting && extractionError && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Package Preparation Failed</AlertTitle>
              <AlertDescription>{extractionError}</AlertDescription>
            </Alert>
          )}

          {/* Section 3: Failed Files List */}
          {!hasFilesOrPackage && !isExtracting && !extractionError ? (
            <EmptyState
              icon={<FileArchive className="size-5 text-muted-foreground" />}
              title="No Route Package Queued"
              description="Export routes from the Routes page or choose an exported ZIP archive or folder from your computer to stream to the Device."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="neutral"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FileUp data-icon="inline-start" />
                    Select Route ZIP
                  </Button>
                  <Button
                    type="button"
                    variant="neutral"
                    size="sm"
                    onClick={() => folderInputRef.current?.click()}
                  >
                    <FolderUp data-icon="inline-start" />
                    Select Folder
                  </Button>
                </div>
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
                      className="text-xs"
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

          {/* Detailed Transfer Log */}
          {transferLogs.length > 0 && (
            <details className="rounded-xl border border-border bg-card p-3">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Detailed Transfer Log ({transferLogs.length} entries)
              </summary>
              <div className="mt-2 max-h-56 overflow-y-auto rounded-lg bg-zinc-950 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-200">
                {transferLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className={cn(
                      entry.level === "ok" && "text-emerald-400",
                      entry.level === "warn" && "text-amber-300",
                      entry.level === "bad" && "text-rose-400"
                    )}
                  >
                    <span className="text-zinc-500">[{entry.time}] </span>
                    {entry.text}
                  </div>
                ))}
              </div>
            </details>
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
    const loaded = file.bytesLoaded ?? file.chunksSent * 4096;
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
                    ? "bg-primary/10 text-brand-text"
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
              ({formatHardwareBytes(file.sizeBytes)})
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
                variant="neutral"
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
                variant="neutral"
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
            <span>Verified &amp; saved on STM32 SD card</span>
          ) : file.status === "transferring" ? (
            <span>
              {formatHardwareBytes(file.bytesLoaded || 0)} / {formatHardwareBytes(file.sizeBytes)}
            </span>
          ) : (
            <span>Size: {formatHardwareBytes(file.sizeBytes)}</span>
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
          <span className="text-brand-text italic">Streaming to STM32 UART...</span>
        ) : (
          <span>Waiting in queue...</span>
        )}
      </div>
    </div>
  );
};
