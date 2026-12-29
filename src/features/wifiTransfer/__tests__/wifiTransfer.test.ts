import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import JSZip from "jszip";
import {
  checkHardwareStatus,
  loginToHardware,
  logoutFromHardware,
  getHardwareRoutes,
  computeCrc32,
  buildStreamBatchBlob,
  uploadZipToHardware,
  validateAndNormalizePath,
  extractZipForTransfer,
  findConflictingRouteIds,
  startTransferSession,
  startTransferFile,
  sendTransferChunk,
  endTransferFile,
  getTransferStatus,
  completeTransferSession,
  cancelTransferSession,
  executeStreamRouteTransfer,
  executeChunkedRouteTransfer,
  isAuthRequiredError,
} from "../services/wifiTransferService";
import {
  getStmImageInfo,
  startStmFlash,
  getStmFlashStatus,
  probeStm32,
  getWifiSettings,
  saveWifiApSettings,
} from "../services/wifiDeviceService";
import * as wifiExportStorage from "../services/wifiExportStorage";
import { useWifiTransferStore } from "../stores/useWifiTransferStore";

describe("Wi-Fi Transfer Service, Device Service & Store (ESP v3.11)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.clear();
    }
    useWifiTransferStore.setState({
      pendingPackage: null,
      customSourceName: null,
      strippedPackagePrefix: "",
      isCheckingStorage: false,
      isDialogOpen: false,
      hardwareIp: "192.168.4.1",
      authToken: "",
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
    });
  });

  describe("Authentication & Status", () => {
    it("logs in with PAS admin PIN and sends X-NTX-Token on status & route queries", async () => {
      const token = "a".repeat(32);
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: { success: true, token, checked_by: "PAS" },
        })
        .mockResolvedValueOnce({
          data: { success: true },
        });

      const loginRes = await loginToHardware("192.168.4.1", "1234");
      expect(loginRes.token).toBe(token);
      expect(axios.post).toHaveBeenCalledWith(
        "http://192.168.4.1/api/login",
        { pin: "1234" },
        expect.objectContaining({
          headers: { "Content-Type": "application/json" },
        })
      );

      vi.spyOn(axios, "get")
        .mockResolvedValueOnce({
          data: {
            device_id: "PAS-1A2B",
            esp_firmware: "esp_firmware 3.11",
            esp_build_date: "26-Dec-2026",
            stm32_firmware: "PAS 2.4.0",
            wifi_status: "online",
            wifi_ssid: "NAVITRONIX-PAS-1A2B",
            wifi_clients: 1,
            wifi_ip: "192.168.4.1",
            storage_status: "ready",
            storage_type: "SD card (STM32)",
            free_bytes: 966656,
            max_chunk_bytes: 4096,
            upload_in_progress: false,
            last_upload_status: "IDLE",
            stm32_status: "ready",
            logged_in: true,
          },
        })
        .mockResolvedValueOnce({
          data: { success: true, routes: ["300", "500"], total: 2 },
        });

      const status = await checkHardwareStatus("192.168.4.1", token);
      expect(axios.get).toHaveBeenCalledWith(
        `http://192.168.4.1/api/status?token=${token}`,
        expect.objectContaining({
          headers: { Accept: "application/json" },
        })
      );
      expect(status.device_id).toBe("PAS-1A2B");
      expect(status.esp_firmware).toBe("esp_firmware 3.11");
      expect(status.storage_type).toBe("SD card (STM32)");

      const routes = await getHardwareRoutes("192.168.4.1", token);
      expect(axios.get).toHaveBeenCalledWith(
        `http://192.168.4.1/api/routes?token=${token}`,
        expect.objectContaining({
          headers: { Accept: "application/json" },
        })
      );
      expect(routes.routes).toEqual(["300", "500"]);

      await logoutFromHardware("192.168.4.1", token);
      expect(axios.post).toHaveBeenCalledWith(
        "http://192.168.4.1/api/logout",
        undefined,
        expect.objectContaining({
          headers: { "X-NTX-Token": token },
        })
      );
    });

    it("detects 401 login_required cleanly from /api/status", async () => {
      vi.spyOn(axios, "get").mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          status: 401,
          data: {
            success: false,
            error: "login_required",
            message: "log in first (PAS admin PIN)",
          },
        },
      });
      vi.spyOn(axios, "isAxiosError").mockReturnValue(true);

      let caught: unknown;
      try {
        await checkHardwareStatus("192.168.4.1");
      } catch (e) {
        caught = e;
      }
      expect(isAuthRequiredError(caught)).toBe(true);
    });

    it("falls back to /api/ping if /api/status is not found (404)", async () => {
      vi.spyOn(axios, "get")
        .mockRejectedValueOnce({
          response: { status: 404 },
        })
        .mockResolvedValueOnce({
          data: {
            deviceId: "SB-FALLBACK",
            wifi_status: "ap_mode",
            firmware: "1.0",
            stm32_status: "ok",
            transfer_status: "idle",
          },
        });

      const status = await checkHardwareStatus("http://192.168.4.1/");
      expect(axios.get).toHaveBeenCalledTimes(2);
      expect(status.device_id).toBe("SB-FALLBACK");
    });

    it("throws a descriptive error when connection fails", async () => {
      vi.spyOn(axios, "get").mockRejectedValueOnce(new Error("Network Error"));

      await expect(checkHardwareStatus("192.168.4.1")).rejects.toThrow(
        /Cannot reach http:\/\/192.168.4.1/
      );
    });
  });

  describe("Path Validation, CRC-32 & Package Extraction", () => {
    it("computes standard IEEE CRC-32 matching zlib", () => {
      const bytes = new TextEncoder().encode("123456789");
      expect(computeCrc32(bytes)).toBe(0xcbf43926);
    });

    it("accepts valid ASCII relative paths and rejects non-ASCII or FAT-forbidden paths", () => {
      expect(validateAndNormalizePath("300.mbin")).toEqual({
        valid: true,
        normalizedPath: "300.mbin",
      });
      expect(validateAndNormalizePath("/300/en_0_2_0_2_6_7.bin")).toEqual({
        valid: true,
        normalizedPath: "300/en_0_2_0_2_6_7.bin",
      });

      expect(validateAndNormalizePath("").valid).toBe(false);
      expect(validateAndNormalizePath("../secret.txt").valid).toBe(false);
      expect(validateAndNormalizePath("300/../test.txt").valid).toBe(false);
      expect(validateAndNormalizePath("300/bad*name.txt").valid).toBe(false);
      expect(validateAndNormalizePath("300/colon:name.txt").valid).toBe(false);
      expect(validateAndNormalizePath("300/route_café.txt").valid).toBe(false);
    });

    it("extracts files, unwraps outer package folder, computes CRC-32, and skips metadata", async () => {
      const zip = new JSZip();
      zip.file("BUS_001_export/pas_config.txt", "cfg");
      zip.file("BUS_001_export/300/UP/route.txt", "route details");
      zip.file("BUS_001_export/300/en_01.bin", new Uint8Array([0x01, 0x02, 0x03, 0x04]));
      zip.file("__MACOSX/._300.mbin", "mac os metadata");
      zip.file(".DS_Store", "mac ds store");
      zip.file("Thumbs.db", "windows thumbs");

      const blob = await zip.generateAsync({ type: "blob" });
      const extracted = await extractZipForTransfer(blob);

      expect(extracted.strippedPrefix).toBe("BUS_001_export");
      expect(extracted.totalFiles).toBe(3);
      expect(extracted.files.map((f) => f.path)).toEqual([
        "300/en_01.bin",
        "300/UP/route.txt",
        "pas_config.txt",
      ]);
      expect(extracted.files[0].crc32).toBe(
        computeCrc32(new Uint8Array([0x01, 0x02, 0x03, 0x04]))
      );
      expect(findConflictingRouteIds(extracted.files, ["300", "999"])).toEqual(["300"]);
    });

    it("encodes NTXF binary batch records in little-endian layout", async () => {
      const data = new Uint8Array([10, 20, 30]);
      const crc = computeCrc32(data);
      const { blob, marks } = buildStreamBatchBlob([
        {
          fileIndex: 1,
          file: {
            id: "a/b.txt",
            path: "a/b.txt",
            sizeBytes: 3,
            crc32: crc,
            chunksTotal: 1,
            chunksSent: 0,
            status: "pending",
            data,
          },
        },
      ]);

      expect(marks).toHaveLength(1);
      const buf = new Uint8Array(await blob.arrayBuffer());
      const view = new DataView(buf.buffer);
      expect(String.fromCharCode(buf[0], buf[1], buf[2], buf[3])).toBe("NTXF");
      expect(view.getUint16(4, true)).toBe(1);
      expect(view.getUint16(6, true)).toBe(7); // "a/b.txt".length
      expect(new TextDecoder().decode(buf.subarray(8, 15))).toBe("a/b.txt");
      expect(view.getUint32(15, true)).toBe(3);
      expect(view.getUint32(19, true)).toBe(crc);
      expect(Array.from(buf.subarray(23, 26))).toEqual([10, 20, 30]);
    });
  });

  describe("Stream & Chunked Route Transfer", () => {
    it("executes batched /api/transfer/stream and handles partial failures without throwing", async () => {
      const token = "b".repeat(32);
      vi.spyOn(axios, "post").mockImplementation((url) => {
        if (url.includes("/api/transfer/start")) {
          return Promise.resolve({ data: { success: true, status: "STARTED" } });
        }
        if (url.includes("/api/transfer/stream")) {
          return Promise.resolve({
            data: {
              success: true,
              processed: 2,
              saved: 1,
              failed: [{ i: 2, e: "file_too_large" }],
              link_baud: 4200000,
              resends: 1,
            },
          });
        }
        if (url.includes("/api/transfer/complete")) {
          return Promise.reject({
            isAxiosError: true,
            response: {
              status: 409,
              data: {
                success: false,
                error: "transfer_incomplete",
                message: "1 file failed",
              },
            },
          });
        }
        return Promise.reject(new Error(`Unexpected URL: ${url}`));
      });

      const files = [
        {
          id: "300/route.txt",
          path: "300/route.txt",
          sizeBytes: 12,
          crc32: computeCrc32(new Uint8Array(12)),
          chunksTotal: 1,
          chunksSent: 0,
          status: "pending" as const,
          data: new Uint8Array(12),
        },
        {
          id: "300/big.bin",
          path: "300/big.bin",
          sizeBytes: 16,
          crc32: computeCrc32(new Uint8Array(16)),
          chunksTotal: 1,
          chunksSent: 0,
          status: "pending" as const,
          data: new Uint8Array(16),
        },
      ];

      const summary = await executeStreamRouteTransfer({
        ipOrUrl: "192.168.4.1",
        token,
        transferId: "route-upload-stream-01",
        files,
        totalFolders: 1,
      });

      expect(summary.filesSaved).toBe(1);
      expect(summary.filesFailed).toBe(1);
      expect(summary.linkBaud).toBe(4200000);
      expect(summary.failedFiles).toEqual([{ path: "300/big.bin", error: "file_too_large" }]);
      expect(files[0].status).toBe("saved");
      expect(files[1].status).toBe("failed");
    });

    it("supports individual chunked endpoints and legacy executeChunkedRouteTransfer", async () => {
      vi.spyOn(axios, "post").mockImplementation((url) => {
        if (url.includes("/api/transfer/start")) {
          return Promise.resolve({ data: { success: true, status: "STARTED" } });
        }
        if (url.includes("/api/transfer/file/start")) {
          return Promise.resolve({ data: { success: true, status: "FILE_READY" } });
        }
        if (url.includes("/api/transfer/file/chunk")) {
          return Promise.resolve({ data: { success: true, status: "CHUNK_SAVED" } });
        }
        if (url.includes("/api/transfer/file/end")) {
          return Promise.resolve({
            data: { success: true, status: "FILE_SAVED", saved_bytes: 600 },
          });
        }
        if (url.includes("/api/transfer/complete")) {
          return Promise.resolve({ data: { success: true, status: "COMPLETED" } });
        }
        if (url.includes("/api/transfer/cancel")) {
          return Promise.resolve({ data: { success: true, message: "Cancelled" } });
        }
        return Promise.reject(new Error("Unknown URL"));
      });
      vi.spyOn(axios, "get").mockResolvedValue({
        data: { success: true, status: "IN_PROGRESS", files_saved: 1 },
      });

      await startTransferSession("192.168.4.1", {
        transfer_id: "t1",
        total_files: 1,
        total_folders: 1,
      });
      await startTransferFile("192.168.4.1", {
        path: "300/route.txt",
        size_bytes: 600,
        file_index: 1,
        total_files: 1,
      });
      await sendTransferChunk("192.168.4.1", 0, 0, new Uint8Array(512));
      await endTransferFile("192.168.4.1", {
        path: "300/route.txt",
        expected_size_bytes: 600,
        expected_chunks: 2,
      });
      await getTransferStatus("192.168.4.1");
      await completeTransferSession("192.168.4.1", { transfer_id: "t1" });
      await cancelTransferSession("192.168.4.1", { transfer_id: "t1" });

      const files = [
        {
          id: "300/route.txt",
          path: "300/route.txt",
          sizeBytes: 600,
          chunksTotal: 2,
          chunksSent: 0,
          status: "pending" as const,
          data: new Uint8Array(600),
        },
      ];
      const summary = await executeChunkedRouteTransfer({
        ipOrUrl: "192.168.4.1",
        transferId: "route-upload-chunk-01",
        files,
        totalFolders: 1,
      });
      expect(summary.filesSaved).toBe(1);
    });

    it("uploads legacy blob via multipart/form-data", async () => {
      vi.spyOn(axios, "post").mockResolvedValueOnce({
        data: { success: true, message: "Package extracted" },
      });
      const response = await uploadZipToHardware({
        ipOrUrl: "192.168.4.1",
        blob: new Blob(["zip"]),
        filename: "test.zip",
      });
      expect(response.success).toBe(true);
    });
  });

  describe("STM32, ESP OTA & Wi-Fi Settings Device Services", () => {
    it("calls STM32 image, flash, probe, and Wi-Fi AP endpoints with X-NTX-Token", async () => {
      const token = "c".repeat(32);
      const getSpy = vi.spyOn(axios, "get").mockResolvedValue({
        data: { success: true, valid: true, name: "pas.bin", ssid: "PAS-AP" },
      });
      const postSpy = vi.spyOn(axios, "post").mockResolvedValue({
        data: { success: true, status: "FLASHING" },
      });

      await getStmImageInfo("192.168.4.1", token);
      expect(getSpy).toHaveBeenCalledWith(
        `http://192.168.4.1/api/stm/image?token=${token}`,
        expect.objectContaining({
          headers: { Accept: "application/json" },
        })
      );

      await startStmFlash("192.168.4.1", { token, verify: true, baud: 115200 });
      expect(postSpy).toHaveBeenCalledWith(
        "http://192.168.4.1/api/stm/flash?verify=1&baud=115200",
        undefined,
        expect.objectContaining({
          headers: expect.objectContaining({ "X-NTX-Token": token }),
        })
      );

      await getStmFlashStatus("192.168.4.1", token);
      await probeStm32("192.168.4.1", token);
      await getWifiSettings("192.168.4.1", token);
      await saveWifiApSettings("192.168.4.1", { ssid: "BUS-101" }, token);
      expect(postSpy).toHaveBeenCalledWith(
        "http://192.168.4.1/api/wifi/ap",
        { ssid: "BUS-101" },
        expect.objectContaining({
          headers: expect.objectContaining({
            "Content-Type": "application/json",
            "X-NTX-Token": token,
          }),
        })
      );
    });
  });

  describe("useWifiTransferStore", () => {
    it("authenticates via loginWithPin and stores token in store", async () => {
      const token = "d".repeat(32);
      vi.spyOn(axios, "post").mockResolvedValueOnce({
        data: { success: true, token, checked_by: "PAS" },
      });
      vi.spyOn(axios, "get")
        .mockResolvedValueOnce({
          data: {
            device_id: "PAS-1234",
            esp_firmware: "esp_firmware 3.11",
            wifi_status: "online",
            stm32_status: "ready",
            storage_status: "ready",
            logged_in: true,
          },
        })
        .mockResolvedValueOnce({
          data: { success: true, routes: ["100"], total: 1 },
        });

      const ok = await useWifiTransferStore.getState().loginWithPin("1234");
      expect(ok).toBe(true);
      const state = useWifiTransferStore.getState();
      expect(state.authToken).toBe(token);
      expect(state.authRequired).toBe(false);
      expect(state.hardwareStatus?.device_id).toBe("PAS-1234");
    });

    it("does NOT clear IndexedDB pending package when startUpload has partial failures", async () => {
      const clearSpy = vi.spyOn(wifiExportStorage, "clearPendingExport").mockResolvedValue();
      vi.spyOn(axios, "post").mockImplementation((url) => {
        if (url.includes("/api/transfer/start")) {
          return Promise.resolve({ data: { success: true, status: "STARTED" } });
        }
        if (url.includes("/api/transfer/stream")) {
          return Promise.resolve({
            data: {
              success: true,
              processed: 2,
              saved: 1,
              failed: [{ i: 2, e: "file_too_large" }],
            },
          });
        }
        if (url.includes("/api/transfer/complete")) {
          return Promise.resolve({ data: { success: true, status: "COMPLETED" } });
        }
        return Promise.reject(new Error("Unknown URL"));
      });
      vi.spyOn(axios, "get").mockResolvedValue({
        data: { device_id: "PAS-1", stm32_status: "ready", logged_in: true },
      });

      useWifiTransferStore.setState({
        pendingPackage: {
          id: "current_package",
          blob: new Blob(["x"]),
          filename: "test.zip",
          format: "pas",
          routeCount: 1,
          sizeBytes: 100,
          createdAt: "2026-12-29T00:00:00Z",
        },
        extractedFiles: [
          {
            id: "300/a.txt",
            path: "300/a.txt",
            sizeBytes: 10,
            crc32: computeCrc32(new Uint8Array(10)),
            chunksTotal: 1,
            chunksSent: 0,
            status: "pending",
            data: new Uint8Array(10),
          },
          {
            id: "300/b.txt",
            path: "300/b.txt",
            sizeBytes: 10,
            crc32: computeCrc32(new Uint8Array(10)),
            chunksTotal: 1,
            chunksSent: 0,
            status: "pending",
            data: new Uint8Array(10),
          },
        ],
      });

      const ok = await useWifiTransferStore.getState().startUpload();
      expect(ok).toBe(false);
      expect(clearSpy).not.toHaveBeenCalled();
      expect(useWifiTransferStore.getState().uploadSuccess).toBe(false);
      expect(useWifiTransferStore.getState().transferSummary?.filesFailed).toBe(1);
    });

    it("retries a single failed file via stream and clears pending package once all saved", async () => {
      const clearSpy = vi.spyOn(wifiExportStorage, "clearPendingExport").mockResolvedValue();
      vi.spyOn(axios, "post").mockImplementation((url) => {
        if (url.includes("/api/transfer/start")) {
          return Promise.resolve({ data: { success: true, status: "STARTED" } });
        }
        if (url.includes("/api/transfer/stream")) {
          return Promise.resolve({
            data: { success: true, processed: 1, saved: 1, failed: [] },
          });
        }
        if (url.includes("/api/transfer/complete")) {
          return Promise.resolve({ data: { success: true, status: "COMPLETED" } });
        }
        return Promise.reject(new Error("Unknown URL"));
      });

      useWifiTransferStore.setState({
        hardwareIp: "192.168.4.1",
        extractedFiles: [
          {
            id: "300/route.txt",
            path: "300/route.txt",
            sizeBytes: 16,
            crc32: computeCrc32(new Uint8Array(16)),
            chunksTotal: 1,
            chunksSent: 0,
            status: "failed",
            error: "stm32_timeout",
            data: new Uint8Array(16),
          },
        ],
        transferSummary: {
          transferId: "initial-test",
          totalFiles: 1,
          filesSaved: 0,
          filesFailed: 1,
          foldersCreated: 1,
          totalBytes: 16,
          bytesTransferred: 0,
          durationMs: 100,
          failedFiles: [{ path: "300/route.txt", error: "stm32_timeout" }],
        },
      });

      const success = await useWifiTransferStore.getState().retrySingleFile("300/route.txt");

      expect(success).toBe(true);
      expect(clearSpy).toHaveBeenCalledTimes(1);
      const state = useWifiTransferStore.getState();
      expect(state.extractedFiles[0].status).toBe("saved");
      expect(state.transferSummary?.filesSaved).toBe(1);
      expect(state.transferSummary?.filesFailed).toBe(0);
      expect(state.uploadSuccess).toBe(true);
    });
  });
});
