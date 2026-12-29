import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const app = express();
const PORT = Number(process.env.SIGNBOARD_PORT || process.env.PORT || 8266);
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const MOCK_SD_DIR =
  process.env.MOCK_SD_DIR || path.resolve(SERVER_DIR, "..", "mock_sd_card");
const MOCK_ADMIN_PIN = process.env.MOCK_ADMIN_PIN || "1234";

if (!fs.existsSync(MOCK_SD_DIR)) {
  fs.mkdirSync(MOCK_SD_DIR, { recursive: true });
}

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Accept", "Authorization", "X-NTX-Token"],
  })
);

app.use(
  express.raw({
    type: "application/octet-stream",
    limit: "10mb",
  })
);

app.use(express.json());

// ============================================================================
// CRC-32 Helper (IEEE 802.3)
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

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// ============================================================================
// Mock Auth, Device & Transfer State
// ============================================================================

const activeTokens = new Set<string>();

interface IMockConfig {
  delayMs: number;
  failFileOnce: string | null;
  failChunkIndex: number | null;
  stm32Connected: boolean;
  requireAuth: boolean;
}

const mockConfig: IMockConfig = {
  delayMs: 15,
  failFileOnce: null,
  failChunkIndex: null,
  stm32Connected: true,
  requireAuth: process.env.MOCK_REQUIRE_AUTH === "true",
};

interface IActiveTransferState {
  transferId: string | null;
  status: "IDLE" | "STARTED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "ERROR";
  totalFiles: number;
  totalFolders: number;
  filesStarted: number;
  filesSaved: number;
  filesFailed: number;
  currentFile: string;
  currentFileSize: number;
  currentFileBytes: number;
  foldersCreated: Set<string>;
  startTime: number;
}

const activeTransfer: IActiveTransferState = {
  transferId: null,
  status: "IDLE",
  totalFiles: 0,
  totalFolders: 0,
  filesStarted: 0,
  filesSaved: 0,
  filesFailed: 0,
  currentFile: "",
  currentFileSize: 0,
  currentFileBytes: 0,
  foldersCreated: new Set(),
  startTime: 0,
};

let wifiSsid = "NAVITRONIX-PAS-MOCK";
let wifiPass = "navitronix";
let wifiDefault = true;

let stagedStmImage = {
  valid: false,
  name: "",
  size: 0,
  crc32: "00000000",
  sp: "0x20020000",
  reset: "0x08000189",
  capacity: 786432,
};

let stmFlashJob = {
  state: "IDLE",
  phase: "",
  percent: 0,
  done: 0,
  total: 0,
  elapsed_ms: 0,
  pid: "0x413",
  bootloader: "3.1",
  addr: "0x08000000",
  size: 0,
  crc32: "00000000",
  baud: 115200,
  verify: true,
  sectors_erased: 0,
  blocks_written: 0,
  blocks_skipped: 0,
  retries: 0,
  app_answered: true,
  app_firmware: "PAS 2.4.0",
  message: "",
};

let currentFileBuffer: Buffer = Buffer.alloc(0);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isAuthenticated(req: Request): boolean {
  if (!mockConfig.requireAuth) return true;
  const tok = String(req.header("X-NTX-Token") || req.query.token || "");
  return tok.length === 32 && activeTokens.has(tok);
}

function requireAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!isAuthenticated(req)) {
    return res.status(401).json({
      success: false,
      error: "login_required",
      message: "log in first (PAS admin PIN)",
      retryable: false,
      detail: 0,
    });
  }
  next();
}

// ============================================================================
// 1. Auth & Hardware Status (/api/login, /api/logout, /api/ping, /api/status)
// ============================================================================

app.post("/api/login", (req: Request, res: Response) => {
  const pin = String(req.body?.pin || "");
  if (!pin || pin.length > 8) {
    return res.status(400).json({
      success: false,
      error: "invalid_param",
      message: "PIN: 1 to 8 characters",
    });
  }
  if (pin !== MOCK_ADMIN_PIN) {
    return res.status(403).json({
      success: false,
      error: "wrong_pin",
      message: "wrong PIN (the PAS admin PIN)",
    });
  }
  const token = crypto.randomBytes(16).toString("hex");
  activeTokens.add(token);
  res.json({ success: true, token, checked_by: "PAS" });
});

app.post("/api/logout", (req: Request, res: Response) => {
  const tok = String(req.header("X-NTX-Token") || "");
  if (tok) activeTokens.delete(tok);
  res.json({ success: true });
});

app.get("/api/ping", (req: Request, res: Response) => {
  if (!isAuthenticated(req)) {
    return res.json({ success: true, login_required: true });
  }
  res.json({
    deviceId: "PAS-MOCK",
    wifi_status: "online",
    firmware: "esp_firmware 3.11",
    stm32_status: mockConfig.stm32Connected ? "ready" : "offline",
    transfer_status: activeTransfer.status.toLowerCase(),
  });
});

app.get("/api/status", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({
    device_id: "PAS-MOCK",
    esp_firmware: "esp_firmware 3.11",
    esp_build_date: "26-Dec-2026",
    stm32_firmware: mockConfig.stm32Connected ? "PAS 2.4.0" : "",
    uart: "UART0 @ 4200000",
    link_note: "fast link",
    wifi_status: "online",
    wifi_ssid: wifiSsid,
    wifi_clients: 1,
    wifi_ip: `127.0.0.1:${PORT}`,
    storage_status: "ready",
    storage_type: "SD card (STM32)",
    upload_format: "chunked application/octet-stream",
    free_bytes: 1024 * 1024 * 512,
    max_chunk_bytes: 4096,
    upload_in_progress:
      activeTransfer.status === "STARTED" || activeTransfer.status === "IN_PROGRESS",
    last_upload_status: activeTransfer.status,
    stm32_status: mockConfig.stm32Connected ? "ready" : "not_connected",
    stm32_flash: stmFlashJob.state,
    stm32_flash_percent: stmFlashJob.percent,
    stm32_image: stagedStmImage,
    free_heap: 44800,
    logged_in: true,
    pas_journey: false,
    wifi_default: wifiDefault,
  });
});

app.get("/api/routes", requireAuthMiddleware, (_req: Request, res: Response) => {
  const routes: string[] = [];
  if (fs.existsSync(MOCK_SD_DIR)) {
    for (const entry of fs.readdirSync(MOCK_SD_DIR, { withFileTypes: true })) {
      if (entry.isDirectory() && !/^(messages|gps_replay|_.*)$/i.test(entry.name)) {
        routes.push(entry.name);
      }
    }
  }
  res.json({ success: true, routes: routes.sort(), total: routes.length });
});

// ============================================================================
// 2. Route Transfer Endpoints
// ============================================================================

app.post("/api/transfer/start", requireAuthMiddleware, async (req: Request, res: Response) => {
  const { transfer_id, total_files = 0, total_folders = 0 } = req.body || {};
  if (!transfer_id || String(transfer_id).length > 40) {
    return res.status(400).json({
      success: false,
      error: "invalid_param",
      message: "transfer_id is required (max 40 ASCII chars)",
    });
  }
  if (mockConfig.delayMs > 0) await sleep(mockConfig.delayMs);

  activeTransfer.transferId = transfer_id;
  activeTransfer.status = "STARTED";
  activeTransfer.totalFiles = Number(total_files);
  activeTransfer.totalFolders = Number(total_folders);
  activeTransfer.filesStarted = 0;
  activeTransfer.filesSaved = 0;
  activeTransfer.filesFailed = 0;
  activeTransfer.currentFile = "";
  activeTransfer.currentFileSize = 0;
  activeTransfer.currentFileBytes = 0;
  activeTransfer.foldersCreated.clear();
  activeTransfer.startTime = Date.now();
  currentFileBuffer = Buffer.alloc(0);

  res.json({ success: true, transfer_id, status: "STARTED" });
});

app.post("/api/transfer/stream", requireAuthMiddleware, async (req: Request, res: Response) => {
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const t0 = Date.now();
  let offset = 0;
  let processed = 0;
  let saved = 0;
  const failed: Array<{ i: number; e: string }> = [];

  if (!activeTransfer.transferId) {
    return res.status(409).json({
      success: false,
      error: "no_transfer",
      message: "No active transfer session",
      retryable: true,
      processed: 0,
      saved: 0,
      failed: [],
    });
  }

  activeTransfer.status = "IN_PROGRESS";

  while (offset < body.length) {
    if (offset + 8 > body.length || body.subarray(offset, offset + 4).toString("ascii") !== "NTXF") {
      return res.status(400).json({
        success: false,
        error: "invalid_param",
        message: "bad stream record",
        processed,
        saved,
        failed,
      });
    }
    const idx = body.readUInt16LE(offset + 4);
    const pathLen = body.readUInt16LE(offset + 6);
    offset += 8;

    if (pathLen === 0 || pathLen > 200 || offset + pathLen + 8 > body.length) {
      return res.status(400).json({
        success: false,
        error: "invalid_param",
        message: "bad stream record",
        processed,
        saved,
        failed,
      });
    }

    const filePath = body.subarray(offset, offset + pathLen).toString("utf8");
    offset += pathLen;
    const size = body.readUInt32LE(offset);
    const expectedCrc = body.readUInt32LE(offset + 4);
    offset += 8;

    if (offset + size > body.length) {
      return res.status(400).json({
        success: false,
        error: "invalid_param",
        message: "upload interrupted",
        processed,
        saved,
        failed,
      });
    }

    const data = body.subarray(offset, offset + size);
    offset += size;

    if (mockConfig.delayMs > 0) await sleep(Math.min(mockConfig.delayMs, 10));

    if (mockConfig.failFileOnce && filePath.includes(mockConfig.failFileOnce)) {
      mockConfig.failFileOnce = null;
      processed++;
      activeTransfer.filesFailed++;
      failed.push({ i: idx, e: "sd_write_failed" });
      continue;
    }

    if (crc32(data) !== expectedCrc) {
      processed++;
      activeTransfer.filesFailed++;
      failed.push({ i: idx, e: "crc_mismatch" });
      continue;
    }

    const targetFullPath = path.join(MOCK_SD_DIR, filePath);
    fs.mkdirSync(path.dirname(targetFullPath), { recursive: true });
    fs.writeFileSync(targetFullPath, data);

    activeTransfer.currentFile = filePath;
    activeTransfer.currentFileSize = size;
    activeTransfer.currentFileBytes = size;
    activeTransfer.filesStarted++;
    activeTransfer.filesSaved++;
    processed++;
    saved++;
  }

  res.json({
    success: true,
    processed,
    saved,
    failed,
    resends: 0,
    ms: Date.now() - t0,
    link_baud: 4200000,
    t_recv: 5,
    t_open: 5,
    t_data: Math.max(1, Date.now() - t0 - 10),
    t_close: 2,
    t_sd: 5,
    stalls: 0,
    heap: 44000,
  });
});

app.post("/api/transfer/file/start", requireAuthMiddleware, async (req: Request, res: Response) => {
  const { path: filePath, size_bytes = 0, file_index = 1, overwrite = false } = req.body || {};
  if (!filePath || filePath.startsWith("/") || filePath.includes("..")) {
    return res.status(400).json({
      success: false,
      error: "invalid_path",
      message: "path missing, longer than 200 bytes or not ASCII",
      retryable: false,
    });
  }
  const targetFullPath = path.join(MOCK_SD_DIR, filePath);
  if (!overwrite && fs.existsSync(targetFullPath)) {
    return res.status(409).json({
      success: false,
      error: "file_exists",
      message: `File already exists: ${filePath}`,
      retryable: false,
    });
  }

  if (mockConfig.delayMs > 0) await sleep(mockConfig.delayMs);
  if (mockConfig.failFileOnce && filePath.includes(mockConfig.failFileOnce)) {
    mockConfig.failFileOnce = null;
    activeTransfer.filesFailed++;
    return res.status(504).json({
      success: false,
      error: "stm32_timeout",
      message: "STM32 did not answer",
      retryable: true,
    });
  }

  activeTransfer.status = "IN_PROGRESS";
  activeTransfer.filesStarted = Number(file_index);
  activeTransfer.currentFile = filePath;
  activeTransfer.currentFileSize = Number(size_bytes);
  activeTransfer.currentFileBytes = 0;
  currentFileBuffer = Buffer.alloc(0);

  fs.mkdirSync(path.dirname(targetFullPath), { recursive: true });
  activeTransfer.foldersCreated.add(path.dirname(filePath));

  res.json({ success: true, path: filePath, status: "FILE_READY" });
});

app.post("/api/transfer/file/chunk", requireAuthMiddleware, async (req: Request, res: Response) => {
  const chunkIndex = Number(req.query.index ?? 0);
  const offset = Number(req.query.offset ?? 0);
  const chunkBuffer: Buffer = Buffer.isBuffer(req.body)
    ? req.body
    : Buffer.from(req.body || "");

  if (mockConfig.delayMs > 0) await sleep(mockConfig.delayMs);
  if (mockConfig.failChunkIndex !== null && chunkIndex === mockConfig.failChunkIndex) {
    mockConfig.failChunkIndex = null;
    return res.status(500).json({
      success: false,
      error: "sd_write_failed",
      message: `STM32 FatFs write failure on chunk ${chunkIndex} at offset ${offset}`,
      retryable: true,
    });
  }

  currentFileBuffer = Buffer.concat([currentFileBuffer, chunkBuffer]);
  activeTransfer.currentFileBytes = currentFileBuffer.length;

  res.json({
    success: true,
    chunk_index: chunkIndex,
    bytes_received: chunkBuffer.length,
    file_bytes_written: currentFileBuffer.length,
    status: "CHUNK_SAVED",
    link_baud: 4200000,
  });
});

app.post("/api/transfer/file/end", requireAuthMiddleware, async (req: Request, res: Response) => {
  const { path: filePath = "", expected_size_bytes = 0 } = req.body || {};
  if (mockConfig.delayMs > 0) await sleep(mockConfig.delayMs);

  if (currentFileBuffer.length !== Number(expected_size_bytes)) {
    return res.status(400).json({
      success: false,
      error: "size_mismatch",
      message: `File size mismatch: expected ${expected_size_bytes}, got ${currentFileBuffer.length}`,
      retryable: true,
    });
  }

  if (filePath) {
    const targetFullPath = path.join(MOCK_SD_DIR, filePath);
    fs.mkdirSync(path.dirname(targetFullPath), { recursive: true });
    fs.writeFileSync(targetFullPath, currentFileBuffer);
  }
  activeTransfer.filesSaved++;

  res.json({
    success: true,
    path: filePath,
    saved_bytes: currentFileBuffer.length,
    status: "FILE_SAVED",
  });
});

app.get("/api/transfer/status", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({
    success: true,
    transfer_id: activeTransfer.transferId || "none",
    status: activeTransfer.status,
    total_files: activeTransfer.totalFiles,
    files_started: activeTransfer.filesStarted,
    files_saved: activeTransfer.filesSaved,
    files_failed: activeTransfer.filesFailed,
    current_file: activeTransfer.currentFile,
    current_file_bytes: activeTransfer.currentFileBytes,
    current_file_size: activeTransfer.currentFileSize,
    folders_created: activeTransfer.foldersCreated.size,
  });
});

app.post("/api/transfer/complete", requireAuthMiddleware, (req: Request, res: Response) => {
  const { transfer_id } = req.body || {};
  activeTransfer.status = "COMPLETED";
  res.json({
    success: true,
    transfer_id: transfer_id || activeTransfer.transferId,
    status: "COMPLETED",
    total_files: activeTransfer.totalFiles,
    files_saved: activeTransfer.filesSaved,
    files_failed: activeTransfer.filesFailed,
    folders_created: activeTransfer.foldersCreated.size,
    total_bytes: 0,
    elapsed_ms: Date.now() - activeTransfer.startTime,
  });
});

app.post("/api/transfer/cancel", requireAuthMiddleware, (_req: Request, res: Response) => {
  activeTransfer.status = "CANCELLED";
  currentFileBuffer = Buffer.alloc(0);
  res.json({ success: true, message: "Transfer cancelled.", partial_deleted: true });
});

// ============================================================================
// 3. STM32 Firmware, ESP OTA & Wi-Fi Settings Endpoints
// ============================================================================

app.get("/api/stm/image", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({ success: true, ...stagedStmImage });
});

app.post("/api/stm/image", requireAuthMiddleware, (req: Request, res: Response) => {
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const name = String(req.query.name || "pas_firmware_ota.bin");
  stagedStmImage = {
    valid: buf.length > 0,
    name,
    size: buf.length,
    crc32: crc32(buf).toString(16).padStart(8, "0"),
    sp: "0x20020000",
    reset: "0x08000189",
    capacity: 786432,
  };
  res.json({ success: true, ...stagedStmImage });
});

app.post("/api/stm/flash", requireAuthMiddleware, (_req: Request, res: Response) => {
  if (!stagedStmImage.valid) {
    return res.status(400).json({
      success: false,
      error: "invalid_param",
      message: "No STM32 image staged on ESP",
    });
  }
  stmFlashJob = {
    ...stmFlashJob,
    state: "FLASHING",
    phase: "write",
    percent: 50,
    done: Math.floor(stagedStmImage.size / 2),
    total: stagedStmImage.size,
    size: stagedStmImage.size,
    crc32: stagedStmImage.crc32,
    message: "Writing blocks...",
  };
  setTimeout(() => {
    stmFlashJob = {
      ...stmFlashJob,
      state: "DONE",
      phase: "done",
      percent: 100,
      done: stagedStmImage.size,
      total: stagedStmImage.size,
      elapsed_ms: 1200,
      sectors_erased: 4,
      blocks_written: Math.ceil(stagedStmImage.size / 256),
      message: "STM32 flashed and verified",
    };
  }, 800);
  res.status(202).json({ success: true, status: "FLASHING", size: stagedStmImage.size });
});

app.post("/api/stm/flash/cancel", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({ success: true, message: "Flash job cancelled." });
});

app.get("/api/stm/flash/status", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({ success: true, ...stmFlashJob });
});

app.post("/api/stm/probe", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({
    success: true,
    status: "APP",
    pid: "0x413",
    chip: "STM32F40x/41x",
    bootloader: "3.1",
    commands: "00 01 02 11 21 31 44 63 73 82 92",
    read_protected: false,
    sp: "0x20020000",
    reset: "0x08000189",
    sync_tries: 1,
  });
});

app.post("/api/stm/boot", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({
    success: true,
    status: "BOOTLOADER",
    pid: "0x413",
    chip: "STM32F40x/41x",
    bootloader: "3.1",
    commands: "00 01 02 11 21 31 44 63 73 82 92",
    read_protected: false,
    sp: "0x20020000",
    reset: "0x08000189",
    sync_tries: 1,
  });
});

app.post("/api/stm/run", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({
    success: true,
    status: "APP",
    message: "BOOT0 low, STM32 reset into its firmware",
  });
});

app.post("/api/esp/ota", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({ success: true, message: "ESP updated, restarting" });
});

app.post("/api/esp/restart", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({ success: true, message: "the ESP restarts now (about 5 s)" });
});

app.get("/api/wifi", requireAuthMiddleware, (_req: Request, res: Response) => {
  res.json({
    success: true,
    ssid: wifiSsid,
    password: wifiPass,
    default: wifiDefault,
    default_ssid: "NAVITRONIX-PAS-MOCK",
    clients: 1,
    last_restart: "",
  });
});

app.post("/api/wifi/ap", requireAuthMiddleware, (req: Request, res: Response) => {
  const { ssid, password } = req.body || {};
  if (ssid) wifiSsid = String(ssid);
  if (password) wifiPass = String(password);
  wifiDefault = false;
  res.json({
    success: true,
    message: "saved: the Wi-Fi restarts with the new name / password, join it again",
  });
});

app.post("/api/wifi/default", requireAuthMiddleware, (_req: Request, res: Response) => {
  wifiSsid = "NAVITRONIX-PAS-MOCK";
  wifiPass = "navitronix";
  wifiDefault = true;
  res.json({
    success: true,
    message: "default Wi-Fi NAVITRONIX-PAS-MOCK restored, join it again",
  });
});

// ============================================================================
// 4. Mock Testing Utilities (/api/mock/*)
// ============================================================================

app.post("/api/mock/config", (req: Request, res: Response) => {
  const { failFileOnce, failChunkIndex, delayMs, stm32Connected, requireAuth } = req.body || {};
  if (failFileOnce !== undefined) mockConfig.failFileOnce = failFileOnce;
  if (failChunkIndex !== undefined) mockConfig.failChunkIndex = failChunkIndex;
  if (typeof delayMs === "number") mockConfig.delayMs = delayMs;
  if (typeof stm32Connected === "boolean") mockConfig.stm32Connected = stm32Connected;
  if (typeof requireAuth === "boolean") mockConfig.requireAuth = requireAuth;
  res.json({ success: true, config: mockConfig });
});

app.get("/api/mock/sd-files", (_req: Request, res: Response) => {
  const listFilesRecursively = (dir: string, base: string = ""): string[] => {
    let results: string[] = [];
    if (!fs.existsSync(dir)) return results;
    for (const file of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, file);
      const relPath = base ? `${base}/${file}` : file;
      if (fs.statSync(fullPath).isDirectory()) {
        results = results.concat(listFilesRecursively(fullPath, relPath));
      } else {
        results.push(relPath);
      }
    }
    return results;
  };

  const files = listFilesRecursively(MOCK_SD_DIR);
  res.json({ mock_sd_dir: MOCK_SD_DIR, file_count: files.length, files });
});

app.post("/api/mock/clear-sd", (_req: Request, res: Response) => {
  if (fs.existsSync(MOCK_SD_DIR)) {
    fs.rmSync(MOCK_SD_DIR, { recursive: true, force: true });
    fs.mkdirSync(MOCK_SD_DIR, { recursive: true });
  }
  res.json({ success: true, message: "Mock SD card cleared." });
});

export { app };

if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, () => {
    console.log(
      `\nESP8266 + STM32 Mock (v3.11 compatible) listening at http://localhost:${PORT}`
    );
    console.log(`Mock SD Directory: ${MOCK_SD_DIR}\n`);
  });
}
