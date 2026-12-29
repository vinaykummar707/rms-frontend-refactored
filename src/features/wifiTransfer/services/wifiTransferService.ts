import axios from "axios";
import JSZip from "jszip";
import type {
  IMicrocontrollerStatus,
  IHardwareLoginResponse,
  IHardwareRoutesResponse,
  IHardwareUploadResponse,
  ITransferStartRequest,
  ITransferStartResponse,
  IFileStartRequest,
  IFileStartResponse,
  IFileChunkResponse,
  IFileEndRequest,
  IFileEndResponse,
  ITransferStreamResponse,
  ITransferStatusResponse,
  ITransferCompleteRequest,
  ITransferCompleteResponse,
  ITransferCancelRequest,
  ITransferCancelResponse,
  ITransferFileItem,
  ITransferSummary,
  ITransferProgress,
} from "../types/wifiTransfer";

export const DEFAULT_CHUNK_SIZE = 512;
export const STREAM_CHUNK_SIZE = 4096;
export const STREAM_BATCH_MAX_BYTES = 1536 * 1024;
export const STREAM_BATCH_MAX_FILES = 64;
export const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MiB
export const MAX_PATH_LENGTH_BYTES = 200;

const DEFAULT_TIMEOUT_MS = 60000;
const STREAM_TIMEOUT_MS = 180000;
const STATUS_TIMEOUT_MS = 8000;
const CHUNK_TIMEOUT_MS = 15000;
const CHUNK_MAX_RETRIES = 2;
const STREAM_MAX_FILE_RETRIES = 5;

const PERMANENT_FILE_ERRORS = new Set([
  "invalid_path",
  "file_too_large",
  "file_exists",
]);

const FATAL_SESSION_ERRORS = new Set([
  "login_required",
  "sd_not_mounted",
  "sd_full",
  "stm32_flashing",
  "journey_running",
]);

export class HardwareApiError extends Error {
  code?: string;
  httpStatus?: number;
  retryable?: boolean;
  detail?: number;
  data?: Record<string, unknown>;

  constructor(
    message: string,
    opts?: {
      code?: string;
      httpStatus?: number;
      retryable?: boolean;
      detail?: number;
      data?: Record<string, unknown>;
      cause?: unknown;
    }
  ) {
    super(message, opts?.cause ? { cause: opts.cause } : undefined);
    this.name = "HardwareApiError";
    this.code = opts?.code;
    this.httpStatus = opts?.httpStatus;
    this.retryable = opts?.retryable;
    this.detail = opts?.detail;
    this.data = opts?.data;
  }
}

export function isAuthRequiredError(error: unknown): boolean {
  if (error instanceof HardwareApiError) {
    return error.code === "login_required" || error.httpStatus === 401;
  }
  return false;
}

export function formatBaseUrl(ipOrUrl: string): string {
  let cleaned = ipOrUrl.trim();
  if (!cleaned.startsWith("http://") && !cleaned.startsWith("https://")) {
    cleaned = `http://${cleaned}`;
  }
  return cleaned.replace(/\/+$/, "");
}

export function buildHardwareHeaders(
  token?: string | null,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (token) {
    headers["X-NTX-Token"] = token;
  }
  return headers;
}

/**
 * Appends `?token=...` for GET requests so they remain CORS simple requests without
 * triggering an `OPTIONS` preflight for the custom `X-NTX-Token` header.
 */
export function appendHardwareTokenQuery(
  url: string,
  token?: string | null
): string {
  if (!token) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

export function extractHardwareError(
  err: unknown,
  fallbackMessage: string
): HardwareApiError {
  if (err instanceof HardwareApiError) {
    return err;
  }
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = (err.response?.data || undefined) as Record<string, unknown> | undefined;
    const code = typeof data?.error === "string" ? data.error : undefined;
    const message =
      (typeof data?.message === "string" && data.message) ||
      (code ? `${code}` : err.message) ||
      fallbackMessage;
    return new HardwareApiError(message, {
      code,
      httpStatus: status,
      retryable: typeof data?.retryable === "boolean" ? data.retryable : undefined,
      detail: typeof data?.detail === "number" ? data.detail : undefined,
      data,
      cause: err,
    });
  }
  return new HardwareApiError(
    err instanceof Error ? err.message : fallbackMessage,
    { cause: err }
  );
}

// ============================================================================
// CRC-32 (IEEE 802.3 / zlib, matching esp_firmware/main/web/index.html)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Validates and normalizes relative path according to FAT / STM32 / ESP specification rules:
 * - Relative path from extracted ZIP root (no leading /)
 * - / as separator
 * - No empty segments, ., or ..
 * - Printable ASCII only (0x20..0x7E) as enforced by ESP is_ascii()
 * - No FAT-forbidden characters: " * : < > ? \ |
 * - Max path length 200 bytes
 */
export function validateAndNormalizePath(path: string): {
  valid: boolean;
  normalizedPath: string;
  error?: string;
} {
  const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "").trim();

  if (!normalized) {
    return { valid: false, normalizedPath: normalized, error: "Empty path" };
  }

  const encoder = new TextEncoder();
  if (encoder.encode(normalized).length > MAX_PATH_LENGTH_BYTES) {
    return {
      valid: false,
      normalizedPath: normalized,
      error: `Path exceeds ${MAX_PATH_LENGTH_BYTES} bytes (${normalized})`,
    };
  }

  // ESP firmware h_file_start() enforces printable ASCII (0x20..0x7E)
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return {
        valid: false,
        normalizedPath: normalized,
        error: `Path must contain printable ASCII characters only (${normalized})`,
      };
    }
  }

  const segments = normalized.split("/");
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") {
      return {
        valid: false,
        normalizedPath: normalized,
        error: `Invalid path traversal segment in "${normalized}"`,
      };
    }
    if (/[*:"<>?\\|]/.test(seg)) {
      return {
        valid: false,
        normalizedPath: normalized,
        error: `FAT-forbidden characters in segment "${seg}"`,
      };
    }
  }

  return { valid: true, normalizedPath: normalized };
}

/**
 * Generates an ASCII transfer identifier (max 40 chars)
 * e.g. route-upload-20261113-a1b2c3
 */
export function generateTransferId(): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randomStr = Math.random().toString(36).substring(2, 8);
  return `route-upload-${dateStr}-${randomStr}`.slice(0, 40);
}

// ============================================================================
// Authentication & Status Endpoints
// ============================================================================

export async function loginToHardware(
  ipOrUrl: string,
  pin: string,
  signal?: AbortSignal
): Promise<IHardwareLoginResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IHardwareLoginResponse>(
      `${baseUrl}/api/login`,
      { pin },
      {
        timeout: 15000,
        signal,
        headers: { "Content-Type": "application/json" },
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Login failed.");
  }
}

export async function logoutFromHardware(
  ipOrUrl: string,
  token: string
): Promise<void> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    await axios.post(
      `${baseUrl}/api/logout`,
      undefined,
      {
        timeout: 5000,
        headers: buildHardwareHeaders(token),
      }
    );
  } catch {
    // Ignore logout failures (e.g., already expired or disconnected)
  }
}

export async function getHardwareRoutes(
  ipOrUrl: string,
  token?: string | null,
  signal?: AbortSignal
): Promise<IHardwareRoutesResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.get<IHardwareRoutesResponse>(
      appendHardwareTokenQuery(`${baseUrl}/api/routes`, token),
      {
        timeout: 15000,
        signal,
        headers: { Accept: "application/json" },
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to read routes from PAS SD card.");
  }
}

/**
 * Checks connectivity and queries the status of the microcontroller signboard.
 * Queries /api/status (with fallback to /api/ping if status endpoint is missing).
 * Throws HardwareApiError with code="login_required" when the ESP requires PIN login.
 */
export async function checkHardwareStatus(
  ipOrUrl: string,
  token?: string | null
): Promise<IMicrocontrollerStatus> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.get<Record<string, unknown>>(
      appendHardwareTokenQuery(`${baseUrl}/api/status`, token),
      {
        timeout: STATUS_TIMEOUT_MS,
        headers: {
          Accept: "application/json",
        },
      }
    );

    const data = (response.data || {}) as Record<string, unknown>;
    const firmware = String(
      data.esp_firmware ||
        data.firmware ||
        data.frimware ||
        data.firmwareVersion ||
        "Unknown"
    );

    if (data.logged_in === false) {
      throw new HardwareApiError("log in first (PAS admin PIN)", {
        code: "login_required",
        httpStatus: 401,
        retryable: false,
        data,
      });
    }

    return {
      ...data,
      device_id: String(data.device_id || data.deviceId || "Unknown Device"),
      esp_firmware: firmware,
      firmware,
      frimware: firmware,
      wifi_status: String(data.wifi_status || data.wifiStatus || "online"),
      wifi_ip: String(data.wifi_ip || data.ip || ipOrUrl),
      storage_status: String(data.storage_status || "ready"),
      storage_type: String(data.storage_type || "SD card (STM32)"),
      upload_format: data.upload_format ? String(data.upload_format) : undefined,
      total_bytes: typeof data.total_bytes === "number" ? data.total_bytes : undefined,
      used_bytes: typeof data.used_bytes === "number" ? data.used_bytes : undefined,
      free_bytes: typeof data.free_bytes === "number" ? data.free_bytes : undefined,
      max_chunk_bytes:
        typeof data.max_chunk_bytes === "number" ? data.max_chunk_bytes : undefined,
      max_zip_upload_bytes:
        typeof data.max_zip_upload_bytes === "number"
          ? data.max_zip_upload_bytes
          : undefined,
      upload_in_progress: Boolean(data.upload_in_progress),
      last_upload_status: String(data.last_upload_status || ""),
      last_saved_file: String(data.last_saved_file || ""),
      stm32_status: String(data.stm32_status || data.stm32Status || "ready"),
      transfer_status: String(
        data.transfer_status || (data.upload_in_progress ? "transferring" : "idle")
      ),
    };
  } catch (error: unknown) {
    if (error instanceof HardwareApiError) {
      throw error;
    }
    const errObj = error as
      | {
          response?: { status?: number; data?: Record<string, unknown> };
          code?: string;
          message?: string;
        }
      | undefined;

    if (errObj?.response?.status === 401) {
      throw extractHardwareError(error, "Log in with the PAS admin PIN.");
    }

    if (errObj?.response?.status === 404) {
      const pingResponse = await axios.get<Record<string, unknown>>(
        appendHardwareTokenQuery(`${baseUrl}/api/ping`, token),
        {
          timeout: STATUS_TIMEOUT_MS,
        }
      );
      const data = (pingResponse.data || {}) as Record<string, unknown>;
      if (data.login_required === true) {
        throw new HardwareApiError("Log in with the PAS admin PIN.", {
          code: "login_required",
          httpStatus: 401,
          retryable: false,
          data,
        });
      }
      const firmware = String(data.firmware || data.frimware || "1.0");
      return {
        ...data,
        device_id: String(data.device_id || data.deviceId || "Device"),
        esp_firmware: firmware,
        firmware,
        frimware: firmware,
        wifi_status: String(data.wifi_status || "online"),
        wifi_ip: baseUrl.replace(/^https?:\/\//, ""),
        stm32_status: String(data.stm32_status || "ready"),
        transfer_status: String(data.transfer_status || "idle"),
      };
    }

    if (errObj?.code === "ECONNABORTED") {
      throw new HardwareApiError(
        `Connection to ${baseUrl} timed out. Verify your Wi-Fi is connected to the Device.`,
        { cause: error }
      );
    }
    if (errObj?.message?.includes("Network Error")) {
      throw new HardwareApiError(
        `Cannot reach ${baseUrl}. Please ensure you are connected to the Device's Wi-Fi hotspot.`,
        { cause: error }
      );
    }

    throw extractHardwareError(error, "Failed to communicate with microcontroller.");
  }
}

// ============================================================================
// ZIP & Folder Package Extraction (Matching esp_firmware/main/web/index.html)
// ============================================================================

function isMetadataFile(entryPath: string): boolean {
  return (
    entryPath.startsWith("__MACOSX/") ||
    /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(entryPath)
  );
}

/**
 * Unwraps a single outer package folder (e.g. `export_pkg/pas_config.txt` -> `pas_config.txt`),
 * while preserving a single route folder (e.g. `300/UP/route.txt` stays `300/UP/route.txt`).
 * Matches `normalize()` in esp_firmware/main/web/index.html.
 */
function unwrapOuterPackageFolder(paths: string[]): {
  paths: string[];
  strippedPrefix: string;
} {
  if (paths.length === 0) return { paths, strippedPrefix: "" };
  const firstTop = paths[0].split("/")[0];
  const allUnderSameTop = paths.every((p) => {
    const parts = p.split("/");
    return parts.length > 1 && parts[0] === firstTop;
  });
  if (!allUnderSameTop) {
    return { paths, strippedPrefix: "" };
  }

  const rest = paths.map((p) => p.slice(firstTop.length + 1));
  const isSingleRoute = rest.some((p) => /^(UP|DOWN)\/route\.txt$/i.test(p));
  const isPackage = rest.some((p) =>
    /^(pas_config\.txt|messages\/|[^/]+\/(UP|DOWN)\/route\.txt$)/i.test(p)
  );

  if (!isSingleRoute && isPackage) {
    return { paths: rest, strippedPrefix: firstTop };
  }
  return { paths, strippedPrefix: "" };
}

function finalizePreparedEntries(
  rawEntries: Array<{ path: string; data: Uint8Array; crc32?: number }>
): {
  transferId: string;
  files: ITransferFileItem[];
  totalFiles: number;
  totalFolders: number;
  totalBytes: number;
  folders: string[];
  strippedPrefix: string;
} {
  const normalizedInput = rawEntries.map((item) => ({
    ...item,
    cleanPath: item.path.replace(/\\/g, "/").replace(/^\/+/, "").trim(),
  }));

  const { paths: unwrappedPaths, strippedPrefix } = unwrapOuterPackageFolder(
    normalizedInput.map((e) => e.cleanPath)
  );

  const files: ITransferFileItem[] = [];
  const folderSet = new Set<string>();
  const seenLowerPaths = new Set<string>();
  let totalBytes = 0;

  for (let i = 0; i < normalizedInput.length; i++) {
    const rawPath = unwrappedPaths[i];
    const data = normalizedInput[i].data;

    const { valid, normalizedPath, error } = validateAndNormalizePath(rawPath);
    if (!valid) {
      throw new Error(error || `Invalid file path "${rawPath}"`);
    }

    const lowerKey = normalizedPath.toLowerCase();
    if (seenLowerPaths.has(lowerKey)) {
      throw new Error(
        `Duplicate FAT32 path detected ("${normalizedPath}"). Send the route package as a clean .zip.`
      );
    }
    seenLowerPaths.add(lowerKey);

    const sizeBytes = data.byteLength;
    if (sizeBytes > MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `File "${normalizedPath}" size (${sizeBytes} bytes) exceeds maximum limit of 4 MiB.`
      );
    }

    const pathParts = normalizedPath.split("/");
    if (pathParts.length > 1) {
      let accumulated = "";
      for (let j = 0; j < pathParts.length - 1; j++) {
        accumulated = accumulated ? `${accumulated}/${pathParts[j]}` : pathParts[j];
        folderSet.add(accumulated);
      }
    }

    const crc32 =
      typeof normalizedInput[i].crc32 === "number"
        ? normalizedInput[i].crc32! >>> 0
        : computeCrc32(data);

    files.push({
      id: normalizedPath,
      path: normalizedPath,
      sizeBytes,
      crc32,
      chunksTotal: Math.max(1, Math.ceil(sizeBytes / STREAM_CHUNK_SIZE)),
      chunksSent: 0,
      status: "pending",
      data,
    });

    totalBytes += sizeBytes;
  }

  if (files.length === 0) {
    throw new Error("The selected package does not contain any valid route files.");
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  const folders = Array.from(folderSet).sort();

  return {
    transferId: generateTransferId(),
    files,
    totalFiles: files.length,
    totalFolders: folders.length,
    totalBytes,
    folders,
    strippedPrefix,
  };
}

/**
 * Extracts a route package ZIP in the browser and prepares file metadata, CRC-32, and paths.
 */
export async function extractZipForTransfer(blob: Blob): Promise<{
  transferId: string;
  files: ITransferFileItem[];
  totalFiles: number;
  totalFolders: number;
  totalBytes: number;
  folders: string[];
  strippedPrefix: string;
}> {
  const zip = await JSZip.loadAsync(blob);
  const rawEntries: Array<{ path: string; data: Uint8Array }> = [];

  const entries = Object.keys(zip.files).sort();
  for (const entryName of entries) {
    const entry = zip.files[entryName];
    if (entry.dir || entryName.endsWith("/") || isMetadataFile(entryName)) {
      continue;
    }
    const data = await entry.async("uint8array");
    rawEntries.push({ path: entryName, data });
  }

  return finalizePreparedEntries(rawEntries);
}

/**
 * Prepares a folder selected via `<input webkitdirectory>` for Wi-Fi SD transfer.
 */
export async function prepareFolderForTransfer(fileList: FileList | File[]): Promise<{
  transferId: string;
  files: ITransferFileItem[];
  totalFiles: number;
  totalFolders: number;
  totalBytes: number;
  folders: string[];
  strippedPrefix: string;
  folderName: string;
}> {
  const filesArr = Array.from(fileList);
  const rawEntries: Array<{ path: string; data: Uint8Array }> = [];

  for (const file of filesArr) {
    const relPath = (file.webkitRelativePath || file.name).replace(/\\/g, "/");
    if (isMetadataFile(relPath)) {
      continue;
    }
    const buf = await file.arrayBuffer();
    rawEntries.push({ path: relPath, data: new Uint8Array(buf) });
  }

  const firstRel = filesArr[0]?.webkitRelativePath || filesArr[0]?.name || "folder";
  const folderName = firstRel.includes("/") ? firstRel.split("/")[0] : "selected-files";
  const prepared = finalizePreparedEntries(rawEntries);

  return {
    ...prepared,
    folderName,
  };
}

// ============================================================================
// Route ID Extraction & Overwrite Check (Matching askOverwrite in index.html)
// ============================================================================

export function extractRouteIdFromPath(path: string): string {
  const parts = path.split("/");
  if (parts[0]?.toLowerCase() === "routes" && parts.length > 2) {
    return parts[1];
  }
  return parts.length > 1 ? parts[0] : "";
}

export function findConflictingRouteIds(
  files: ITransferFileItem[],
  routesOnDevice: string[]
): string[] {
  const onDeviceLower = new Set(routesOnDevice.map((r) => String(r).toLowerCase()));
  const conflicts = new Map<string, string>();
  for (const file of files) {
    const rid = extractRouteIdFromPath(file.path);
    if (!rid || /^(messages|gps_replay|_.*)$/i.test(rid)) {
      continue;
    }
    const key = rid.toLowerCase();
    if (onDeviceLower.has(key) && !conflicts.has(key)) {
      conflicts.set(key, rid);
    }
  }
  return Array.from(conflicts.values());
}

// ============================================================================
// API Endpoints (ESP Firmware v3.11)
// ============================================================================

export async function startTransferSession(
  ipOrUrl: string,
  req: ITransferStartRequest,
  signal?: AbortSignal,
  token?: string | null
): Promise<ITransferStartResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<ITransferStartResponse>(
      `${baseUrl}/api/transfer/start`,
      req,
      {
        timeout: DEFAULT_TIMEOUT_MS,
        signal,
        headers: buildHardwareHeaders(token, { "Content-Type": "application/json" }),
      }
    );
    return response.data;
  } catch (err: unknown) {
    const hwErr = extractHardwareError(err, "Failed to start transfer session");
    hwErr.message = `Failed to start transfer session: ${hwErr.message}`;
    throw hwErr;
  }
}

export interface IStreamBatchRecordMark {
  file: ITransferFileItem;
  fileIndex: number; // 1-based index sent in NTXF header
  headerStart: number;
  dataStart: number;
  size: number;
}

/**
 * Encodes a batch of files into the ESP `POST /api/transfer/stream` binary format:
 * `"NTXF" | idx u16 LE | path_len u16 LE | path | size u32 LE | crc32 u32 LE | data`
 */
export function buildStreamBatchBlob(
  batch: Array<{ file: ITransferFileItem; fileIndex: number }>
): { blob: Blob; marks: IStreamBatchRecordMark[]; totalDataBytes: number } {
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const marks: IStreamBatchRecordMark[] = [];
  let pos = 0;
  let totalDataBytes = 0;

  for (const { file, fileIndex } of batch) {
    const pathBytes = encoder.encode(file.path);
    const header = new Uint8Array(16 + pathBytes.length);
    const view = new DataView(header.buffer);
    const crc = typeof file.crc32 === "number" ? file.crc32 >>> 0 : computeCrc32(file.data);

    header.set([78, 84, 88, 70], 0); // "NTXF"
    view.setUint16(4, fileIndex, true);
    view.setUint16(6, pathBytes.length, true);
    header.set(pathBytes, 8);
    view.setUint32(8 + pathBytes.length, file.sizeBytes, true);
    view.setUint32(12 + pathBytes.length, crc, true);

    const dataCopy = new Uint8Array(file.data.byteLength);
    dataCopy.set(file.data);

    marks.push({
      file,
      fileIndex,
      headerStart: pos,
      dataStart: pos + header.length,
      size: file.sizeBytes,
    });

    pos += header.length + file.sizeBytes;
    totalDataBytes += file.sizeBytes;
    parts.push(header, dataCopy);
  }

  return {
    blob: new Blob(parts, { type: "application/octet-stream" }),
    marks,
    totalDataBytes,
  };
}

export async function streamTransferBatch(
  ipOrUrl: string,
  batchBlob: Blob,
  options?: {
    token?: string | null;
    signal?: AbortSignal;
    onUploadProgress?: (loaded: number, total: number) => void;
  }
): Promise<ITransferStreamResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<ITransferStreamResponse>(
      `${baseUrl}/api/transfer/stream`,
      batchBlob,
      {
        timeout: STREAM_TIMEOUT_MS,
        signal: options?.signal,
        headers: buildHardwareHeaders(options?.token, {
          "Content-Type": "application/octet-stream",
        }),
        onUploadProgress: (evt) => {
          if (options?.onUploadProgress) {
            options.onUploadProgress(evt.loaded, evt.total || batchBlob.size);
          }
        },
      }
    );
    return response.data;
  } catch (err: unknown) {
    if (axios.isCancel(err) || options?.signal?.aborted) {
      throw new HardwareApiError("Transfer cancelled.", { code: "cancelled", cause: err });
    }
    throw extractHardwareError(err, "Stream batch upload failed");
  }
}

export async function startTransferFile(
  ipOrUrl: string,
  req: IFileStartRequest,
  signal?: AbortSignal,
  token?: string | null
): Promise<IFileStartResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IFileStartResponse>(
      `${baseUrl}/api/transfer/file/start`,
      req,
      {
        timeout: DEFAULT_TIMEOUT_MS,
        signal,
        headers: buildHardwareHeaders(token, { "Content-Type": "application/json" }),
      }
    );
    return response.data;
  } catch (err: unknown) {
    const hwErr = extractHardwareError(err, "Failed to prepare file");
    hwErr.message = `Failed to prepare file "${req.path}": ${hwErr.message}`;
    throw hwErr;
  }
}

export async function sendTransferChunk(
  ipOrUrl: string,
  chunkIndex: number,
  offset: number,
  chunkBytes: Uint8Array,
  signal?: AbortSignal,
  token?: string | null
): Promise<IFileChunkResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);

  const bufferSlice = chunkBytes.buffer.slice(
    chunkBytes.byteOffset,
    chunkBytes.byteOffset + chunkBytes.byteLength
  );

  let lastError: unknown = null;
  for (let attempt = 0; attempt <= CHUNK_MAX_RETRIES; attempt++) {
    try {
      const response = await axios.post<IFileChunkResponse>(
        `${baseUrl}/api/transfer/file/chunk?index=${chunkIndex}&offset=${offset}`,
        bufferSlice,
        {
          timeout: CHUNK_TIMEOUT_MS,
          signal,
          headers: buildHardwareHeaders(token, {
            "Content-Type": "application/octet-stream",
          }),
          responseType: "json",
        }
      );
      return response.data;
    } catch (err: unknown) {
      lastError = err;
      if (axios.isCancel(err) || signal?.aborted) {
        throw new HardwareApiError("Transfer cancelled.", { code: "cancelled", cause: err });
      }
      const data = (axios.isAxiosError(err) && err.response?.data) as
        | Record<string, unknown>
        | undefined;
      if (data?.retryable === false) {
        break;
      }
      if (attempt < CHUNK_MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
  }

  const hwErr = extractHardwareError(lastError, "Chunk upload failed");
  hwErr.message = `Chunk ${chunkIndex} write failed: ${hwErr.message}`;
  throw hwErr;
}

export async function endTransferFile(
  ipOrUrl: string,
  req: IFileEndRequest,
  signal?: AbortSignal,
  token?: string | null
): Promise<IFileEndResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IFileEndResponse>(
      `${baseUrl}/api/transfer/file/end`,
      req,
      {
        timeout: DEFAULT_TIMEOUT_MS,
        signal,
        headers: buildHardwareHeaders(token, { "Content-Type": "application/json" }),
      }
    );
    return response.data;
  } catch (err: unknown) {
    const hwErr = extractHardwareError(err, "Failed to finalize file");
    hwErr.message = `Failed to finalize file "${req.path}": ${hwErr.message}`;
    throw hwErr;
  }
}

export async function getTransferStatus(
  ipOrUrl: string,
  signal?: AbortSignal,
  token?: string | null
): Promise<ITransferStatusResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.get<ITransferStatusResponse>(
      appendHardwareTokenQuery(`${baseUrl}/api/transfer/status`, token),
      {
        timeout: STATUS_TIMEOUT_MS,
        signal,
        headers: { Accept: "application/json" },
      }
    );
    return response.data;
  } catch (err: unknown) {
    const hwErr = extractHardwareError(err, "Failed to query transfer status");
    hwErr.message = `Failed to query transfer status: ${hwErr.message}`;
    throw hwErr;
  }
}

export async function completeTransferSession(
  ipOrUrl: string,
  req: ITransferCompleteRequest,
  signal?: AbortSignal,
  token?: string | null
): Promise<ITransferCompleteResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<ITransferCompleteResponse>(
      `${baseUrl}/api/transfer/complete`,
      req,
      {
        timeout: DEFAULT_TIMEOUT_MS,
        signal,
        headers: buildHardwareHeaders(token, { "Content-Type": "application/json" }),
      }
    );
    return response.data;
  } catch (err: unknown) {
    const hwErr = extractHardwareError(err, "Failed to complete transfer session");
    hwErr.message = `Failed to complete transfer session: ${hwErr.message}`;
    throw hwErr;
  }
}

export async function cancelTransferSession(
  ipOrUrl: string,
  req: ITransferCancelRequest,
  token?: string | null
): Promise<ITransferCancelResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<ITransferCancelResponse>(
      `${baseUrl}/api/transfer/cancel`,
      req,
      {
        timeout: 8000,
        headers: buildHardwareHeaders(token, { "Content-Type": "application/json" }),
      }
    );
    return response.data;
  } catch (err: unknown) {
    const hwErr = extractHardwareError(err, "Failed to cancel transfer");
    return {
      success: false,
      error: hwErr.message,
    };
  }
}

// ============================================================================
// Primary Stream Route Transfer Orchestrator (ESP Firmware v3.11)
// ============================================================================

export interface IExecuteTransferOptions {
  ipOrUrl: string;
  token?: string | null;
  transferId: string;
  files: ITransferFileItem[];
  totalFolders: number;
  chunkSize?: number;
  onProgress?: (progress: ITransferProgress) => void;
  onFileStatusUpdate?: (file: ITransferFileItem) => void;
  onTransferStatusPoll?: (status: ITransferStatusResponse) => void;
  onLog?: (message: string, level?: "info" | "ok" | "warn" | "bad") => void;
  signal?: AbortSignal;
}

const sleepMs = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new HardwareApiError("Transfer cancelled.", { code: "cancelled" }));
      return;
    }
    const id = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(id);
      reject(new HardwareApiError("Transfer cancelled.", { code: "cancelled" }));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/**
 * Executes high-speed batched streaming transfer matching esp_firmware/main/web/index.html:
 * 1. POST /api/transfer/start
 * 2. POST /api/transfer/stream with NTXF binary batches (up to 1536 KiB / 64 files)
 * 3. Per-file failure tracking, `no_transfer` session recovery, and transient retries
 * 4. POST /api/transfer/complete
 */
export async function executeStreamRouteTransfer(
  options: IExecuteTransferOptions
): Promise<ITransferSummary> {
  const {
    ipOrUrl,
    token,
    transferId,
    files,
    totalFolders,
    onProgress,
    onFileStatusUpdate,
    onLog,
    signal,
  } = options;

  const startTime = Date.now();
  const totalFiles = files.length;
  const totalBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);

  let currentTransferId = transferId;
  let bytesSaved = 0;
  let filesSaved = 0;
  let filesFailed = 0;
  let totalResends = 0;
  let lastLinkBaud: number | undefined;
  const failedFiles: Array<{ path: string; error: string }> = [];

  const triesByPath = new Map<string, number>();
  const indexByPath = new Map<string, number>();
  let pending = [...files];

  const startSession = async (pendingCount: number) => {
    pending.forEach((f, idx) => indexByPath.set(f.path, idx + 1));
    await startTransferSession(
      ipOrUrl,
      {
        transfer_id: currentTransferId,
        total_files: pendingCount,
        total_folders: totalFolders,
      },
      signal,
      token
    );
  };

  try {
    onProgress?.({
      currentFileIndex: 0,
      totalFiles,
      currentFilePath: "",
      currentFileSize: 0,
      currentFileLoaded: 0,
      currentChunkIndex: 0,
      currentTotalChunks: 0,
      overallBytesLoaded: 0,
      overallBytesTotal: totalBytes,
      percentage: 0,
      statusMessage: "Initializing transfer session on microcontroller...",
    });

    onLog?.(
      `${totalFiles} files, ${totalFolders} folders (${(totalBytes / 1024).toFixed(1)} KB)`,
      "info"
    );

    await startSession(pending.length);

    let batchNumber = 0;
    while (pending.length > 0) {
      if (signal?.aborted) {
        throw new HardwareApiError("Transfer cancelled.", { code: "cancelled" });
      }

      batchNumber++;
      const batch: Array<{ file: ITransferFileItem; fileIndex: number }> = [];
      let batchBytes = 0;
      for (const file of pending) {
        if (
          batch.length > 0 &&
          (batchBytes + file.sizeBytes > STREAM_BATCH_MAX_BYTES ||
            batch.length >= STREAM_BATCH_MAX_FILES)
        ) {
          break;
        }
        batch.push({ file, fileIndex: indexByPath.get(file.path) || batch.length + 1 });
        batchBytes += file.sizeBytes;
      }

      for (const { file } of batch) {
        file.status = "transferring";
        file.bytesLoaded = 0;
        file.error = undefined;
        onFileStatusUpdate?.(file);
      }

      const { blob, marks } = buildStreamBatchBlob(batch);
      const batchStartBytes = bytesSaved;

      let streamResp: ITransferStreamResponse | null = null;
      let streamErr: HardwareApiError | null = null;

      try {
        streamResp = await streamTransferBatch(ipOrUrl, blob, {
          token,
          signal,
          onUploadProgress: (loaded) => {
            let k = 0;
            while (k + 1 < marks.length && loaded >= marks[k + 1].headerStart) {
              k++;
            }
            let before = 0;
            for (let i = 0; i < k; i++) {
              before += marks[i].size;
            }
            const currentMark = marks[k];
            const currentLoaded = currentMark
              ? Math.max(0, Math.min(currentMark.size, loaded - currentMark.dataStart))
              : 0;
            const overall = Math.min(totalBytes, batchStartBytes + before + currentLoaded);
            const pct = totalBytes > 0 ? Math.round((overall * 100) / totalBytes) : 100;

            onProgress?.({
              currentFileIndex: Math.min(totalFiles, filesSaved + filesFailed + k + 1),
              totalFiles,
              currentFilePath: currentMark?.file.path || "",
              currentFileSize: currentMark?.size || 0,
              currentFileLoaded: currentLoaded,
              currentChunkIndex: batchNumber,
              currentTotalChunks: batch.length,
              overallBytesLoaded: overall,
              overallBytesTotal: totalBytes,
              percentage: pct,
              statusMessage: currentMark
                ? `Streaming batch #${batchNumber}: ${currentMark.file.path}`
                : `Streaming batch #${batchNumber}...`,
              linkBaud: lastLinkBaud,
            });
          },
        });
      } catch (err: unknown) {
        if (signal?.aborted || (err instanceof HardwareApiError && err.code === "cancelled")) {
          throw err;
        }
        streamErr = extractHardwareError(err, "Batch stream failed");
        const errData = streamErr.data as Partial<ITransferStreamResponse> | undefined;
        if (errData && typeof errData.processed === "number") {
          streamResp = {
            success: false,
            processed: errData.processed,
            saved: errData.saved || 0,
            failed: Array.isArray(errData.failed) ? errData.failed : [],
            resends: errData.resends,
            link_baud: errData.link_baud,
            ms: errData.ms,
            error: streamErr.code,
            message: streamErr.message,
          };
        }
      }

      if (streamResp?.resends) totalResends += streamResp.resends;
      if (streamResp?.link_baud) lastLinkBaud = streamResp.link_baud;

      const processedCount =
        streamResp && typeof streamResp.processed === "number" ? streamResp.processed : 0;
      const failByIdx = new Map<number, string>();
      for (const f of streamResp?.failed || []) {
        failByIdx.set(f.i, f.e);
      }

      const handledPaths = new Set<string>();
      for (const mark of marks.slice(0, processedCount)) {
        const { file, fileIndex } = mark;
        const failCode = failByIdx.get(fileIndex);
        if (!failCode) {
          handledPaths.add(file.path);
          file.status = "saved";
          file.bytesLoaded = file.sizeBytes;
          file.chunksSent = file.chunksTotal;
          file.error = undefined;
          filesSaved++;
          bytesSaved += file.sizeBytes;
          onFileStatusUpdate?.(file);
          onLog?.(`SAVED ${file.path} (${file.sizeBytes} B)`, "ok");
        } else {
          const tries = (triesByPath.get(file.path) || 0) + 1;
          triesByPath.set(file.path, tries);

          if (PERMANENT_FILE_ERRORS.has(failCode) || tries >= STREAM_MAX_FILE_RETRIES) {
            handledPaths.add(file.path);
            file.status = "failed";
            file.error = failCode;
            filesFailed++;
            failedFiles.push({ path: file.path, error: failCode });
            onFileStatusUpdate?.(file);
            onLog?.(`FAILED ${file.path}: ${failCode}`, "bad");
          } else {
            file.status = "pending";
            file.error = failCode;
            onFileStatusUpdate?.(file);
            onLog?.(`Retrying ${file.path} later (${failCode})`, "warn");
          }
        }
      }

      pending = pending.filter((f) => !handledPaths.has(f.path));

      if (streamErr) {
        if (streamErr.code && FATAL_SESSION_ERRORS.has(streamErr.code)) {
          // Mark remaining pending files as failed with the fatal error and abort
          for (const rem of pending) {
            rem.status = "failed";
            rem.error = streamErr.message;
            filesFailed++;
            failedFiles.push({ path: rem.path, error: streamErr.message });
            onFileStatusUpdate?.(rem);
          }
          onLog?.(`Fatal hardware error: ${streamErr.message}`, "bad");
          throw streamErr;
        }

        if (streamErr.code === "no_transfer") {
          onLog?.("STM32 session lost (no_transfer) — querying status & restarting...", "warn");
          try {
            await getTransferStatus(ipOrUrl, signal, token);
          } catch {
            // Best-effort status check
          }
          currentTransferId = generateTransferId();
          await startSession(pending.length);
          continue;
        }

        const targetMark = marks[processedCount] || marks[0];
        if (targetMark) {
          const targetFile = targetMark.file;
          const tries = (triesByPath.get(targetFile.path) || 0) + 1;
          triesByPath.set(targetFile.path, tries);
          onLog?.(
            `${targetFile.path}: ${streamErr.message} (attempt ${tries}/${STREAM_MAX_FILE_RETRIES})`,
            "warn"
          );

          if (tries >= STREAM_MAX_FILE_RETRIES) {
            pending = pending.filter((f) => f.path !== targetFile.path);
            targetFile.status = "failed";
            targetFile.error = streamErr.message;
            filesFailed++;
            failedFiles.push({ path: targetFile.path, error: streamErr.message });
            onFileStatusUpdate?.(targetFile);
          } else {
            await sleepMs(1500, signal);
          }
        } else {
          throw streamErr;
        }
      }
    }

    onProgress?.({
      currentFileIndex: totalFiles,
      totalFiles,
      currentFilePath: "",
      currentFileSize: 0,
      currentFileLoaded: 0,
      currentChunkIndex: 0,
      currentTotalChunks: 0,
      overallBytesLoaded: bytesSaved,
      overallBytesTotal: totalBytes,
      percentage: 100,
      statusMessage: "Finalizing transfer session on microcontroller...",
      linkBaud: lastLinkBaud,
    });

    try {
      const completeRes = await completeTransferSession(
        ipOrUrl,
        { transfer_id: currentTransferId },
        signal,
        token
      );
      onLog?.(
        `Transfer completed: ${completeRes.files_saved ?? filesSaved} file(s) saved`,
        filesFailed > 0 ? "warn" : "ok"
      );
    } catch (completeErr: unknown) {
      // Do not discard per-file summary if STM32 returns transfer_incomplete when some files failed
      if (filesFailed === 0) {
        throw completeErr;
      }
      const msg =
        completeErr instanceof Error ? completeErr.message : "Transfer incomplete";
      onLog?.(`Complete notice: ${msg}`, "warn");
    }

    return {
      transferId: currentTransferId,
      totalFiles,
      filesSaved,
      filesFailed,
      foldersCreated: totalFolders,
      totalBytes,
      bytesTransferred: bytesSaved,
      durationMs: Date.now() - startTime,
      linkBaud: lastLinkBaud,
      resends: totalResends,
      failedFiles,
    };
  } catch (error: unknown) {
    if (
      signal?.aborted ||
      (error instanceof HardwareApiError && error.code === "cancelled") ||
      (error instanceof Error && error.message.includes("cancelled"))
    ) {
      try {
        await cancelTransferSession(ipOrUrl, { transfer_id: currentTransferId }, token);
      } catch {
        // ignore cancel call failures
      }
      throw new HardwareApiError("Transfer cancelled.", { code: "cancelled", cause: error });
    }
    throw error;
  }
}

/**
 * Legacy per-file chunked transfer orchestrator (kept for compatibility and fallback).
 * Uses `overwrite: true` in `/api/transfer/file/start` and preserves `ITransferSummary` on partial failure.
 */
export async function executeChunkedRouteTransfer(
  options: IExecuteTransferOptions
): Promise<ITransferSummary> {
  const {
    ipOrUrl,
    token,
    transferId,
    files,
    totalFolders,
    chunkSize = DEFAULT_CHUNK_SIZE,
    onProgress,
    onFileStatusUpdate,
    onTransferStatusPoll,
    signal,
  } = options;

  const startTime = Date.now();
  const totalFiles = files.length;
  const totalBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);

  let overallBytesLoaded = 0;
  let filesSaved = 0;
  let filesFailed = 0;
  const failedFiles: Array<{ path: string; error: string }> = [];

  let pollIntervalId: ReturnType<typeof setInterval> | null = null;
  const startPolling = () => {
    if (pollIntervalId) return;
    pollIntervalId = setInterval(async () => {
      if (signal?.aborted) return;
      try {
        const hardwareStatus = await getTransferStatus(ipOrUrl, signal, token);
        onTransferStatusPoll?.(hardwareStatus);
      } catch {
        // Non-blocking poll failure
      }
    }, 1500);
  };

  const stopPolling = () => {
    if (pollIntervalId) {
      clearInterval(pollIntervalId);
      pollIntervalId = null;
    }
  };

  try {
    onProgress?.({
      currentFileIndex: 0,
      totalFiles,
      currentFilePath: "",
      currentFileSize: 0,
      currentFileLoaded: 0,
      currentChunkIndex: 0,
      currentTotalChunks: 0,
      overallBytesLoaded: 0,
      overallBytesTotal: totalBytes,
      percentage: 0,
      statusMessage: "Initializing transfer session on microcontroller...",
    });

    await startTransferSession(
      ipOrUrl,
      {
        transfer_id: transferId,
        total_files: totalFiles,
        total_folders: totalFolders,
      },
      signal,
      token
    );

    startPolling();

    for (let fileIndex = 0; fileIndex < totalFiles; fileIndex++) {
      if (signal?.aborted) {
        throw new Error("Transfer cancelled by user.");
      }

      const file = files[fileIndex];
      file.status = "transferring";
      file.bytesLoaded = 0;
      file.chunksSent = 0;
      onFileStatusUpdate?.(file);

      const sizeBytes = file.sizeBytes;
      const chunksCount = sizeBytes === 0 ? 0 : Math.ceil(sizeBytes / chunkSize);
      file.chunksTotal = chunksCount;

      onProgress?.({
        currentFileIndex: fileIndex + 1,
        totalFiles,
        currentFilePath: file.path,
        currentFileSize: sizeBytes,
        currentFileLoaded: 0,
        currentChunkIndex: 0,
        currentTotalChunks: chunksCount,
        overallBytesLoaded,
        overallBytesTotal: totalBytes,
        percentage: totalBytes > 0 ? Math.round((overallBytesLoaded * 100) / totalBytes) : 0,
        statusMessage: `Opening "${file.path}" on STM32 SD card...`,
      });

      try {
        await startTransferFile(
          ipOrUrl,
          {
            path: file.path,
            size_bytes: sizeBytes,
            file_index: fileIndex + 1,
            total_files: totalFiles,
            overwrite: true,
          },
          signal,
          token
        );

        for (let chunkIdx = 0; chunkIdx < chunksCount; chunkIdx++) {
          if (signal?.aborted) {
            throw new Error("Transfer cancelled by user.");
          }

          const offset = chunkIdx * chunkSize;
          const chunkEnd = Math.min(offset + chunkSize, sizeBytes);
          const chunkData = file.data.subarray(offset, chunkEnd);

          onProgress?.({
            currentFileIndex: fileIndex + 1,
            totalFiles,
            currentFilePath: file.path,
            currentFileSize: sizeBytes,
            currentFileLoaded: offset,
            currentChunkIndex: chunkIdx + 1,
            currentTotalChunks: chunksCount,
            overallBytesLoaded: overallBytesLoaded + offset,
            overallBytesTotal: totalBytes,
            percentage:
              totalBytes > 0
                ? Math.round(((overallBytesLoaded + offset) * 100) / totalBytes)
                : 0,
            statusMessage: `Streaming chunk ${chunkIdx + 1}/${chunksCount} for "${file.path}"...`,
          });

          await sendTransferChunk(ipOrUrl, chunkIdx, offset, chunkData, signal, token);
          file.chunksSent = chunkIdx + 1;
          file.bytesLoaded = chunkEnd;
          onFileStatusUpdate?.(file);
        }

        onProgress?.({
          currentFileIndex: fileIndex + 1,
          totalFiles,
          currentFilePath: file.path,
          currentFileSize: sizeBytes,
          currentFileLoaded: sizeBytes,
          currentChunkIndex: chunksCount,
          currentTotalChunks: chunksCount,
          overallBytesLoaded: overallBytesLoaded + sizeBytes,
          overallBytesTotal: totalBytes,
          percentage:
            totalBytes > 0
              ? Math.round(((overallBytesLoaded + sizeBytes) * 100) / totalBytes)
              : 0,
          statusMessage: `Flushing & verifying "${file.path}" on STM32 FatFs...`,
        });

        const endRes = await endTransferFile(
          ipOrUrl,
          {
            path: file.path,
            expected_size_bytes: sizeBytes,
            expected_chunks: chunksCount,
          },
          signal,
          token
        );

        if (endRes.success && endRes.status === "FILE_SAVED") {
          file.status = "saved";
          file.bytesLoaded = sizeBytes;
          filesSaved++;
          overallBytesLoaded += sizeBytes;
          onFileStatusUpdate?.(file);
        } else {
          throw new Error(endRes.message || "File could not be verified on STM32 SD card");
        }
      } catch (err: unknown) {
        if (signal?.aborted) {
          throw err;
        }
        if (err instanceof HardwareApiError && err.code && FATAL_SESSION_ERRORS.has(err.code)) {
          throw err;
        }
        file.status = "failed";
        file.error = err instanceof Error ? err.message : "Failed to transfer file";
        filesFailed++;
        failedFiles.push({ path: file.path, error: file.error || "Unknown error" });
        onFileStatusUpdate?.(file);
      }
    }

    onProgress?.({
      currentFileIndex: totalFiles,
      totalFiles,
      currentFilePath: "",
      currentFileSize: 0,
      currentFileLoaded: 0,
      currentChunkIndex: 0,
      currentTotalChunks: 0,
      overallBytesLoaded,
      overallBytesTotal: totalBytes,
      percentage: 100,
      statusMessage: "Finalizing transfer session on microcontroller...",
    });

    try {
      await completeTransferSession(ipOrUrl, { transfer_id: transferId }, signal, token);
    } catch (completeErr) {
      if (filesFailed === 0) {
        throw completeErr;
      }
    }

    return {
      transferId,
      totalFiles,
      filesSaved,
      filesFailed,
      foldersCreated: totalFolders,
      totalBytes,
      bytesTransferred: overallBytesLoaded,
      durationMs: Date.now() - startTime,
      failedFiles,
    };
  } catch (error: unknown) {
    if (
      signal?.aborted ||
      (error instanceof Error && error.message.includes("cancelled"))
    ) {
      try {
        await cancelTransferSession(ipOrUrl, { transfer_id: transferId }, token);
      } catch {
        // ignore cancel call failures
      }
      throw new Error("Transfer cancelled.", { cause: error });
    }
    throw error;
  } finally {
    stopPolling();
  }
}

// ============================================================================
// Legacy Multipart Fallback
// ============================================================================

/**
 * Uploads the route ZIP binary blob to the microcontroller via legacy /api/upload.
 * Maintained for backward compatibility with older firmware.
 */
export async function uploadZipToHardware(options: {
  ipOrUrl: string;
  blob: Blob;
  filename?: string;
  onProgress?: (percentage: number, loaded: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<IHardwareUploadResponse> {
  const { ipOrUrl, blob, filename = "routes_export.zip", onProgress, signal } = options;
  const baseUrl = formatBaseUrl(ipOrUrl);

  const formData = new FormData();
  formData.append("file", blob, filename);

  try {
    const response = await axios.post<IHardwareUploadResponse>(
      `${baseUrl}/api/upload`,
      formData,
      {
        timeout: DEFAULT_TIMEOUT_MS,
        signal,
        headers: {
          "Content-Type": "multipart/form-data",
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total && progressEvent.total > 0) {
            const percent = Math.min(
              100,
              Math.round((progressEvent.loaded * 100) / progressEvent.total)
            );
            onProgress?.(percent, progressEvent.loaded, progressEvent.total);
          }
        },
      }
    );

    return response.data || { success: true };
  } catch (error: unknown) {
    if (axios.isCancel(error) || (error as Error)?.name === "CanceledError") {
      throw new Error("Upload was cancelled.", { cause: error });
    }
    if (axios.isAxiosError(error)) {
      if (error.code === "ECONNABORTED") {
        throw new Error(
          "Upload timed out. The microcontroller may have taken too long to write the files.",
          { cause: error }
        );
      }
      const data = error.response?.data as Record<string, unknown> | undefined;
      const serverError =
        (typeof data?.error === "string" && data.error) ||
        (typeof data?.message === "string" && data.message);
      if (serverError) {
        throw new Error(`Microcontroller error: ${serverError}`, { cause: error });
      }
      if (error.message?.includes("Network Error")) {
        throw new Error(
          "Network connection dropped during transfer. Ensure you remain connected to the Signboard Wi-Fi.",
          { cause: error }
        );
      }
    }
    throw new Error(
      error instanceof Error
        ? error.message
        : "Failed to upload routes package to microcontroller.",
      { cause: error }
    );
  }
}
