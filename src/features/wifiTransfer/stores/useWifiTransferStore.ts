import { create } from "zustand";
import type {
  IPendingSignboardZip,
  IMicrocontrollerStatus,
  ITransferFileItem,
  ITransferSummary,
  ITransferProgress,
  ITransferStatusResponse,
} from "../types/wifiTransfer";
import {
  getPendingExport,
  clearPendingExport,
  savePendingExport,
} from "../services/wifiExportStorage";
import {
  checkHardwareStatus,
  extractZipForTransfer,
  prepareFolderForTransfer,
  executeStreamRouteTransfer,
  loginToHardware,
  logoutFromHardware,
  getHardwareRoutes,
  extractRouteIdFromPath,
  isAuthRequiredError,
  HardwareApiError,
} from "../services/wifiTransferService";

const STORAGE_IP_KEY = "navitronix_hardware_ip";
const STORAGE_TOKEN_PREFIX = "ntx_esp_token_";
const DEFAULT_HARDWARE_IP = "192.168.4.1";

export interface ITransferLogEntry {
  id: string;
  time: string;
  text: string;
  level: "info" | "ok" | "warn" | "bad";
}

function getStoredHardwareIp(): string {
  if (typeof window !== "undefined") {
    return localStorage.getItem(STORAGE_IP_KEY) || DEFAULT_HARDWARE_IP;
  }
  return DEFAULT_HARDWARE_IP;
}

function getStoredToken(ip: string): string {
  if (typeof window !== "undefined" && ip) {
    try {
      return sessionStorage.getItem(`${STORAGE_TOKEN_PREFIX}${ip.trim()}`) || "";
    } catch {
      return "";
    }
  }
  return "";
}

function saveStoredToken(ip: string, token: string): void {
  if (typeof window !== "undefined" && ip) {
    try {
      const key = `${STORAGE_TOKEN_PREFIX}${ip.trim()}`;
      if (token) {
        sessionStorage.setItem(key, token);
      } else {
        sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  }
}

export interface WifiTransferState {
  // Offline package
  pendingPackage: IPendingSignboardZip | null;
  customSourceName: string | null;
  strippedPackagePrefix: string;
  isCheckingStorage: boolean;
  isDialogOpen: boolean;

  // Hardware connection, auth & diagnostics
  hardwareIp: string;
  authToken: string;
  authRequired: boolean;
  authCheckedBy: string | null;
  isLoggingIn: boolean;
  authError: string | null;
  hardwareStatus: IMicrocontrollerStatus | null;
  isCheckingStatus: boolean;
  statusError: string | null;

  // Routes already present on PAS SD card (for overwrite check)
  routesOnDevice: string[];
  isLoadingRoutes: boolean;
  routesError: string | null;
  skippedRoutes: string[];

  // Extracted files & folders
  extractedFiles: ITransferFileItem[];
  extractedFolders: string[];
  isExtracting: boolean;
  extractionError: string | null;
  transferId: string;

  // Transfer state
  isUploading: boolean;
  retryingFilePath: string | null;
  uploadProgress: number; // 0-100
  uploadBytesLoaded: number;
  uploadBytesTotal: number;
  uploadSuccess: boolean;
  uploadError: string | null;
  transferProgress: ITransferProgress | null;
  transferSummary: ITransferSummary | null;
  hardwareTransferStatus: ITransferStatusResponse | null;
  transferLogs: ITransferLogEntry[];
  abortController: AbortController | null;

  // Actions
  openDialog: () => void;
  closeDialog: () => void;
  setHardwareIp: (ip: string) => void;
  loginWithPin: (pin: string) => Promise<boolean>;
  logoutDevice: () => Promise<void>;
  clearAuthSession: (reason?: string) => void;
  loadPendingPackage: () => Promise<void>;
  storeNewPackage: (data: Omit<IPendingSignboardZip, "id">) => Promise<void>;
  setCustomZipFile: (file: File) => Promise<void>;
  setCustomFolderFiles: (fileList: FileList | File[]) => Promise<void>;
  extractCurrentPackage: () => Promise<void>;
  checkStatus: () => Promise<boolean>;
  loadRoutesOnDevice: () => Promise<void>;
  toggleSkipRoute: (routeId: string) => void;
  setSkippedRoutes: (routeIds: string[]) => void;
  appendLog: (text: string, level?: "info" | "ok" | "warn" | "bad") => void;
  startUpload: () => Promise<boolean>;
  retrySingleFile: (filePath: string) => Promise<boolean>;
  retryFailedFiles: () => Promise<boolean>;
  cancelTransfer: () => void;
  discardPackage: () => Promise<void>;
  resetUploadState: () => void;
}

const initialIp = getStoredHardwareIp();

export const useWifiTransferStore = create<WifiTransferState>((set, get) => ({
  pendingPackage: null,
  customSourceName: null,
  strippedPackagePrefix: "",
  isCheckingStorage: false,
  isDialogOpen: false,

  hardwareIp: initialIp,
  authToken: getStoredToken(initialIp),
  authRequired: false,
  authCheckedBy: null,
  isLoggingIn: false,
  authError: null,
  hardwareStatus: null,
  isCheckingStatus: false,
  statusError: null,

  routesOnDevice: [],
  isLoadingRoutes: false,
  routesError: null,
  skippedRoutes: [],

  extractedFiles: [],
  extractedFolders: [],
  isExtracting: false,
  extractionError: null,
  transferId: "",

  isUploading: false,
  retryingFilePath: null,
  uploadProgress: 0,
  uploadBytesLoaded: 0,
  uploadBytesTotal: 0,
  uploadSuccess: false,
  uploadError: null,
  transferProgress: null,
  transferSummary: null,
  hardwareTransferStatus: null,
  transferLogs: [],
  abortController: null,

  openDialog: () => {
    set({ isDialogOpen: true });
    get()
      .loadPendingPackage()
      .then(() => get().extractCurrentPackage());
    get().checkStatus();
  },

  closeDialog: () => {
    const { isUploading, cancelTransfer, uploadSuccess } = get();
    if (isUploading) {
      cancelTransfer();
    }
    if (uploadSuccess) {
      set({
        pendingPackage: null,
        customSourceName: null,
        strippedPackagePrefix: "",
        extractedFiles: [],
        extractedFolders: [],
        skippedRoutes: [],
        uploadSuccess: false,
        uploadProgress: 0,
        uploadBytesLoaded: 0,
        uploadBytesTotal: 0,
        transferSummary: null,
        transferProgress: null,
      });
    }
    set({ isDialogOpen: false });
  },

  setHardwareIp: (ip: string) => {
    const cleanIp = ip.trim();
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_IP_KEY, cleanIp);
    }
    const storedToken = getStoredToken(cleanIp);
    set({
      hardwareIp: cleanIp,
      authToken: storedToken,
      authRequired: false,
      authError: null,
      authCheckedBy: null,
      hardwareStatus: null,
      statusError: null,
      routesOnDevice: [],
      routesError: null,
    });
  },

  clearAuthSession: (reason?: string) => {
    const { hardwareIp } = get();
    saveStoredToken(hardwareIp, "");
    set({
      authToken: "",
      authRequired: true,
      authCheckedBy: null,
      hardwareStatus: null,
      authError: reason || "Session ended. Enter the PAS admin PIN to continue.",
    });
  },

  loginWithPin: async (pin: string): Promise<boolean> => {
    const { hardwareIp } = get();
    const trimmed = pin.trim();
    if (!trimmed) {
      set({ authError: "Enter the PAS admin PIN." });
      return false;
    }

    set({ isLoggingIn: true, authError: null });
    try {
      const res = await loginToHardware(hardwareIp, trimmed);
      if (!res.success || !res.token) {
        set({
          isLoggingIn: false,
          authError: res.message || "Login failed.",
        });
        return false;
      }
      saveStoredToken(hardwareIp, res.token);
      set({
        authToken: res.token,
        authRequired: false,
        authCheckedBy: res.checked_by || null,
        isLoggingIn: false,
        authError: null,
        statusError: null,
      });
      await get().checkStatus();
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof HardwareApiError
          ? err.code === "login_locked" && err.detail
            ? `Too many wrong PINs. Wait ${err.detail}s before trying again.`
            : err.message
          : err instanceof Error
            ? err.message
            : "Login failed.";
      set({
        isLoggingIn: false,
        authError: msg,
      });
      return false;
    }
  },

  logoutDevice: async () => {
    const { hardwareIp, authToken } = get();
    if (authToken) {
      await logoutFromHardware(hardwareIp, authToken);
    }
    saveStoredToken(hardwareIp, "");
    set({
      authToken: "",
      authRequired: true,
      authCheckedBy: null,
      authError: null,
      hardwareStatus: null,
      routesOnDevice: [],
    });
  },

  appendLog: (text: string, level: "info" | "ok" | "warn" | "bad" = "info") => {
    const entry: ITransferLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      time: new Date().toLocaleTimeString(),
      text,
      level,
    };
    set((state) => ({
      transferLogs: [...state.transferLogs.slice(-499), entry],
    }));
  },

  loadPendingPackage: async () => {
    set({ isCheckingStorage: true });
    try {
      const pkg = await getPendingExport();
      set({ pendingPackage: pkg, isCheckingStorage: false });
    } catch {
      set({ pendingPackage: null, isCheckingStorage: false });
    }
  },

  storeNewPackage: async (data: Omit<IPendingSignboardZip, "id">) => {
    await savePendingExport(data);
    set({ customSourceName: null });
    await get().loadPendingPackage();
    await get().extractCurrentPackage();
  },

  setCustomZipFile: async (file: File) => {
    const customPkg: IPendingSignboardZip = {
      id: "current_package",
      blob: file,
      filename: file.name,
      format: "v2",
      routeCount: 1,
      sizeBytes: file.size,
      createdAt: new Date().toISOString(),
    };
    await savePendingExport(customPkg);
    set({
      pendingPackage: customPkg,
      customSourceName: null,
      strippedPackagePrefix: "",
      extractedFiles: [],
      extractedFolders: [],
      skippedRoutes: [],
      transferSummary: null,
      uploadSuccess: false,
      uploadError: null,
    });
    await get().extractCurrentPackage();
  },

  setCustomFolderFiles: async (fileList: FileList | File[]) => {
    set({
      isExtracting: true,
      extractionError: null,
      transferSummary: null,
      uploadSuccess: false,
      uploadError: null,
      skippedRoutes: [],
    });
    try {
      const prepared = await prepareFolderForTransfer(fileList);
      set({
        pendingPackage: null,
        customSourceName: prepared.folderName,
        strippedPackagePrefix: prepared.strippedPrefix,
        extractedFiles: prepared.files,
        extractedFolders: prepared.folders,
        transferId: prepared.transferId,
        isExtracting: false,
        extractionError: null,
      });
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Failed to prepare selected folder.";
      set({
        extractedFiles: [],
        extractedFolders: [],
        isExtracting: false,
        extractionError: errorMsg,
      });
    }
  },

  extractCurrentPackage: async () => {
    const { pendingPackage, customSourceName, extractedFiles } = get();
    if (!pendingPackage?.blob) {
      if (!customSourceName || extractedFiles.length === 0) {
        set({
          extractedFiles: [],
          extractedFolders: [],
          strippedPackagePrefix: "",
          extractionError: null,
          isExtracting: false,
        });
      }
      return;
    }

    set({ isExtracting: true, extractionError: null });
    try {
      const extracted = await extractZipForTransfer(pendingPackage.blob);
      set({
        extractedFiles: extracted.files,
        extractedFolders: extracted.folders,
        strippedPackagePrefix: extracted.strippedPrefix,
        transferId: extracted.transferId,
        isExtracting: false,
        extractionError: null,
      });
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : "Failed to parse and extract ZIP package in browser.";
      set({
        extractedFiles: [],
        extractedFolders: [],
        strippedPackagePrefix: "",
        isExtracting: false,
        extractionError: errorMsg,
      });
    }
  },

  checkStatus: async (): Promise<boolean> => {
    const { hardwareIp, authToken } = get();
    if (!hardwareIp) return false;

    set({ isCheckingStatus: true, statusError: null });
    try {
      const status = await checkHardwareStatus(hardwareIp, authToken);
      set({
        hardwareStatus: status,
        authRequired: false,
        isCheckingStatus: false,
        statusError: null,
      });
      // Also fetch route list in background if authenticated
      void get().loadRoutesOnDevice();
      return true;
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) {
        saveStoredToken(hardwareIp, "");
        set({
          authToken: "",
          authRequired: true,
          hardwareStatus: null,
          isCheckingStatus: false,
          statusError: null,
        });
        return false;
      }
      const errorMsg =
        err instanceof Error ? err.message : "Failed to connect to microcontroller.";
      set({
        hardwareStatus: null,
        isCheckingStatus: false,
        statusError: errorMsg,
      });
      return false;
    }
  },

  loadRoutesOnDevice: async () => {
    const { hardwareIp, authToken, authRequired } = get();
    if (!hardwareIp || authRequired) return;

    set({ isLoadingRoutes: true, routesError: null });
    try {
      const res = await getHardwareRoutes(hardwareIp, authToken);
      set({
        routesOnDevice: Array.isArray(res.routes) ? res.routes : [],
        isLoadingRoutes: false,
        routesError: null,
      });
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) {
        get().clearAuthSession();
        set({ isLoadingRoutes: false });
        return;
      }
      const msg =
        err instanceof Error ? err.message : "Could not check routes on PAS SD card.";
      set({
        routesOnDevice: [],
        isLoadingRoutes: false,
        routesError: msg,
      });
    }
  },

  toggleSkipRoute: (routeId: string) => {
    const lower = routeId.toLowerCase();
    set((state) => {
      const exists = state.skippedRoutes.some((r) => r.toLowerCase() === lower);
      return {
        skippedRoutes: exists
          ? state.skippedRoutes.filter((r) => r.toLowerCase() !== lower)
          : [...state.skippedRoutes, routeId],
      };
    });
  },

  setSkippedRoutes: (routeIds: string[]) => {
    set({ skippedRoutes: routeIds });
  },

  startUpload: async (): Promise<boolean> => {
    const {
      pendingPackage,
      hardwareIp,
      authToken,
      extractedFiles,
      skippedRoutes,
    } = get();

    if (!pendingPackage && extractedFiles.length === 0) {
      set({ uploadError: "No pending package or folder found to upload." });
      return false;
    }

    let filesToTransfer = extractedFiles;
    let transferId = get().transferId;

    if ((!filesToTransfer || filesToTransfer.length === 0) && pendingPackage?.blob) {
      set({ isExtracting: true, uploadError: null });
      try {
        const extracted = await extractZipForTransfer(pendingPackage.blob);
        filesToTransfer = extracted.files;
        transferId = extracted.transferId;
        set({
          extractedFiles: filesToTransfer,
          extractedFolders: extracted.folders,
          strippedPackagePrefix: extracted.strippedPrefix,
          transferId,
          isExtracting: false,
        });
      } catch (err: unknown) {
        const errorMsg =
          err instanceof Error ? err.message : "Failed to extract package in browser.";
        set({
          isExtracting: false,
          isUploading: false,
          uploadError: errorMsg,
        });
        return false;
      }
    }

    const skipSet = new Set(skippedRoutes.map((r) => r.toLowerCase()));
    const selectedFiles =
      skipSet.size > 0
        ? filesToTransfer.filter(
            (f) => !skipSet.has(extractRouteIdFromPath(f.path).toLowerCase())
          )
        : filesToTransfer;

    if (selectedFiles.length === 0) {
      set({ uploadError: "Nothing to send: every route in this package was marked to keep on the PAS." });
      return false;
    }

    // Recalculate folder count for selected files
    const selectedFolderSet = new Set<string>();
    for (const f of selectedFiles) {
      const parts = f.path.split("/");
      if (parts.length > 1) {
        let acc = "";
        for (let i = 0; i < parts.length - 1; i++) {
          acc = acc ? `${acc}/${parts[i]}` : parts[i];
          selectedFolderSet.add(acc);
        }
      }
    }

    const abortController = new AbortController();
    const totalBytes = selectedFiles.reduce((sum, f) => sum + f.sizeBytes, 0);

    set({
      isUploading: true,
      uploadProgress: 0,
      uploadBytesLoaded: 0,
      uploadBytesTotal: totalBytes,
      uploadSuccess: false,
      uploadError: null,
      transferSummary: null,
      transferLogs: [],
      abortController,
    });

    if (skipSet.size > 0) {
      get().appendLog(`Kept on PAS (not sent): ${skippedRoutes.join(", ")}`, "info");
    }

    try {
      const summary = await executeStreamRouteTransfer({
        ipOrUrl: hardwareIp,
        token: authToken,
        transferId: transferId || `route-upload-${Date.now()}`,
        files: selectedFiles,
        totalFolders: selectedFolderSet.size,
        signal: abortController.signal,
        onProgress: (progress) => {
          set({
            transferProgress: progress,
            uploadProgress: progress.percentage,
            uploadBytesLoaded: progress.overallBytesLoaded,
            uploadBytesTotal: progress.overallBytesTotal,
          });
        },
        onFileStatusUpdate: (updatedFile) => {
          set((state) => ({
            extractedFiles: state.extractedFiles.map((f) =>
              f.path === updatedFile.path ? { ...updatedFile } : f
            ),
          }));
        },
        onLog: (msg, level) => {
          get().appendLog(msg, level);
        },
      });

      const allSaved = summary.filesFailed === 0;
      if (allSaved) {
        await clearPendingExport();
      }

      set({
        isUploading: false,
        uploadProgress: allSaved ? 100 : get().uploadProgress,
        uploadSuccess: allSaved,
        uploadError: allSaved
          ? null
          : `${summary.filesFailed} file(s) failed to transfer. Retry failed files below.`,
        transferSummary: summary,
        abortController: null,
      });

      // Refresh device status & routes list after transfer
      void get().checkStatus();
      return allSaved;
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) {
        get().clearAuthSession("Session expired during transfer. Log in again.");
      }
      const isCancelled =
        (err instanceof Error && err.message.includes("cancelled")) ||
        abortController.signal.aborted;
      const errorMsg =
        err instanceof Error ? err.message : "Failed to upload routes package.";
      set({
        isUploading: false,
        uploadSuccess: false,
        uploadError: isCancelled ? "Transfer cancelled by user." : errorMsg,
        abortController: null,
      });
      return false;
    }
  },

  retrySingleFile: async (filePath: string): Promise<boolean> => {
    const { extractedFiles, hardwareIp, authToken, isUploading, retryingFilePath } = get();
    if (isUploading || retryingFilePath) return false;

    const targetFile = extractedFiles.find((f) => f.path === filePath);
    if (!targetFile) return false;

    const abortController = new AbortController();
    set({
      retryingFilePath: filePath,
      abortController,
    });

    const fileToRetry: ITransferFileItem = {
      ...targetFile,
      status: "transferring",
      error: undefined,
      chunksSent: 0,
      bytesLoaded: 0,
    };

    const pathParts = filePath.split("/");
    const foldersCount = pathParts.length > 1 ? pathParts.length - 1 : 0;
    const retryTransferId = `route-retry-${Date.now().toString(36).substring(2, 8)}`;

    try {
      const summary = await executeStreamRouteTransfer({
        ipOrUrl: hardwareIp,
        token: authToken,
        transferId: retryTransferId,
        files: [fileToRetry],
        totalFolders: foldersCount,
        signal: abortController.signal,
        onFileStatusUpdate: (updatedFile) => {
          set((state) => ({
            extractedFiles: state.extractedFiles.map((f) =>
              f.path === updatedFile.path ? { ...updatedFile } : f
            ),
          }));
        },
        onLog: (msg, level) => get().appendLog(msg, level),
      });

      const success = summary.filesSaved === 1;
      const updatedFilesSnapshot = get().extractedFiles.map((f) =>
        f.path === filePath
          ? {
              ...f,
              status: success ? ("saved" as const) : ("failed" as const),
              error: success ? undefined : f.error,
            }
          : f
      );
      const remainingFailed = updatedFilesSnapshot.filter((f) => f.status === "failed");
      const allSaved = remainingFailed.length === 0;

      if (allSaved) {
        await clearPendingExport();
      }

      set((state) => {
        const prevSummary = state.transferSummary;
        let newSummary = prevSummary;
        if (prevSummary && success) {
          newSummary = {
            ...prevSummary,
            filesSaved: prevSummary.filesSaved + 1,
            filesFailed: Math.max(0, prevSummary.filesFailed - 1),
            failedFiles: prevSummary.failedFiles.filter((ff) => ff.path !== filePath),
          };
        }

        return {
          retryingFilePath: null,
          abortController: null,
          extractedFiles: updatedFilesSnapshot,
          transferSummary: newSummary,
          uploadSuccess: allSaved,
          uploadError:
            remainingFailed.length > 0
              ? `${remainingFailed.length} file(s) failed to transfer.`
              : null,
        };
      });

      return success;
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) {
        get().clearAuthSession("Session expired. Log in again.");
      }
      const errorMsg =
        err instanceof Error ? err.message : "Failed to retry file transfer";
      set((state) => ({
        retryingFilePath: null,
        abortController: null,
        extractedFiles: state.extractedFiles.map((f) =>
          f.path === filePath
            ? { ...f, status: "failed" as const, error: errorMsg }
            : f
        ),
      }));
      return false;
    }
  },

  retryFailedFiles: async (): Promise<boolean> => {
    const { extractedFiles, hardwareIp, authToken, isUploading, retryingFilePath } = get();
    if (isUploading || retryingFilePath) return false;

    const failedFiles = extractedFiles.filter((f) => f.status === "failed");
    if (failedFiles.length === 0) return true;

    const abortController = new AbortController();
    const totalBytes = failedFiles.reduce((acc, f) => acc + f.sizeBytes, 0);

    set({
      isUploading: true,
      uploadProgress: 0,
      uploadBytesLoaded: 0,
      uploadBytesTotal: totalBytes,
      abortController,
      uploadError: null,
    });

    const folderSet = new Set<string>();
    for (const f of failedFiles) {
      const parts = f.path.split("/");
      if (parts.length > 1) {
        let accumulated = "";
        for (let i = 0; i < parts.length - 1; i++) {
          accumulated = accumulated ? `${accumulated}/${parts[i]}` : parts[i];
          folderSet.add(accumulated);
        }
      }
    }

    const retryTransferId = `route-retry-all-${Date.now().toString(36).substring(2, 8)}`;

    try {
      const summary = await executeStreamRouteTransfer({
        ipOrUrl: hardwareIp,
        token: authToken,
        transferId: retryTransferId,
        files: failedFiles,
        totalFolders: folderSet.size,
        signal: abortController.signal,
        onProgress: (progress) => {
          set({
            transferProgress: progress,
            uploadProgress: progress.percentage,
            uploadBytesLoaded: progress.overallBytesLoaded,
            uploadBytesTotal: progress.overallBytesTotal,
          });
        },
        onFileStatusUpdate: (updatedFile) => {
          set((state) => ({
            extractedFiles: state.extractedFiles.map((f) =>
              f.path === updatedFile.path ? { ...updatedFile } : f
            ),
          }));
        },
        onLog: (msg, level) => get().appendLog(msg, level),
      });

      const updatedSnapshot = get().extractedFiles;
      const remainingFailed = updatedSnapshot.filter((f) => f.status === "failed");
      const allSaved = remainingFailed.length === 0;

      if (allSaved) {
        await clearPendingExport();
      }

      set((state) => {
        const prevSummary = state.transferSummary;
        let newSummary = prevSummary;
        if (prevSummary) {
          newSummary = {
            ...prevSummary,
            filesSaved: prevSummary.filesSaved + summary.filesSaved,
            filesFailed: remainingFailed.length,
            failedFiles: remainingFailed.map((f) => ({
              path: f.path,
              error: f.error || "Transfer failed",
            })),
          };
        }

        return {
          isUploading: false,
          abortController: null,
          uploadProgress: allSaved ? 100 : state.uploadProgress,
          uploadSuccess: allSaved,
          uploadError:
            remainingFailed.length > 0
              ? `${remainingFailed.length} file(s) failed to transfer.`
              : null,
          transferSummary: newSummary,
        };
      });

      return summary.filesFailed === 0;
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) {
        get().clearAuthSession("Session expired. Log in again.");
      }
      const errorMsg =
        err instanceof Error ? err.message : "Failed to retry transfer.";
      set({
        isUploading: false,
        abortController: null,
        uploadError: errorMsg,
      });
      return false;
    }
  },

  cancelTransfer: () => {
    const { abortController } = get();
    if (abortController) {
      abortController.abort();
    }
    set({
      isUploading: false,
      uploadError: "Transfer cancelled by user.",
      abortController: null,
    });
  },

  discardPackage: async () => {
    await clearPendingExport();
    set({
      pendingPackage: null,
      customSourceName: null,
      strippedPackagePrefix: "",
      extractedFiles: [],
      extractedFolders: [],
      skippedRoutes: [],
      transferSummary: null,
      transferProgress: null,
      uploadError: null,
      uploadSuccess: false,
      transferLogs: [],
    });
  },

  resetUploadState: () => {
    set({
      uploadProgress: 0,
      uploadBytesLoaded: 0,
      uploadBytesTotal: 0,
      uploadSuccess: false,
      uploadError: null,
      transferSummary: null,
      transferProgress: null,
      transferLogs: [],
    });
  },
}));
