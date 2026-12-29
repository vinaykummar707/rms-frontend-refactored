export interface IPendingSignboardZip {
  id: "current_package";
  blob: Blob;
  filename: string;
  format: "v1" | "v2" | "pas";
  routeCount: number;
  sizeBytes: number;
  createdAt: string;
  organizationId?: string;
  depotId?: string;
}

export interface IStmImageSummary {
  valid: boolean;
  name: string;
  size: number;
  crc32: string;
  sp?: string;
  reset?: string;
  capacity?: number;
}

/**
 * Hardware status reported by the ESP-12F microcontroller via GET /api/status (v3.11)
 * or fallback GET /api/ping.
 */
export interface IMicrocontrollerStatus {
  device_id: string;
  esp_firmware?: string;
  esp_build_date?: string;
  stm32_firmware?: string;
  firmware?: string;
  frimware?: string; // backwards compatibility with legacy spelling
  uart?: string;
  link_note?: string;
  wifi_status: string;
  wifi_ssid?: string;
  wifi_clients?: number;
  wifi_ip?: string;
  storage_status?: string;
  storage_type?: string;
  upload_format?: string;
  total_bytes?: number;
  used_bytes?: number;
  free_bytes?: number;
  max_chunk_bytes?: number;
  max_zip_upload_bytes?: number;
  upload_in_progress?: boolean;
  last_upload_status?: string;
  last_saved_file?: string;
  stm32_status: string;
  stm32_flash?: string;
  stm32_flash_percent?: number;
  stm32_image?: IStmImageSummary;
  free_heap?: number;
  logged_in?: boolean;
  pas_journey?: boolean;
  wifi_default?: boolean;
  login_required?: boolean;
  transfer_status?: string;
  [key: string]: unknown;
}

/** Legacy response type kept for backwards compatibility */
export interface IHardwareUploadResponse {
  success: boolean;
  message?: string;
  routeCount?: number;
  [key: string]: unknown;
}

// ============================================================================
// Hardware Auth & Route Listing (ESP Firmware v3.11)
// ============================================================================

export interface IHardwareLoginResponse {
  success: boolean;
  token?: string;
  checked_by?: "PAS" | "saved PIN" | "factory PIN" | string;
  error?: string;
  message?: string;
  detail?: number;
}

export interface IHardwareRoutesResponse {
  success: boolean;
  routes: string[];
  total: number;
  error?: string;
  message?: string;
}

// ============================================================================
// Navitronix PAS - Route File Transfer API (v3.11 Stream + Chunked Fallback)
// ============================================================================

export interface ITransferStartRequest {
  transfer_id: string;
  total_files: number;
  total_folders: number;
}

export interface ITransferStartResponse {
  success: boolean;
  transfer_id: string;
  status: "STARTED" | string;
  error?: string;
  message?: string;
}

export interface IFileStartRequest {
  path: string;
  size_bytes: number;
  file_index: number;
  total_files: number;
  overwrite?: boolean;
}

export interface IFileStartResponse {
  success: boolean;
  path: string;
  status: "FILE_READY" | string;
  error?: string;
  message?: string;
}

export interface IFileChunkResponse {
  success: boolean;
  chunk_index: number;
  bytes_received: number;
  file_bytes_written: number;
  status: "CHUNK_SAVED" | string;
  link_baud?: number;
  error?: string;
  message?: string;
}

export interface IFileEndRequest {
  path: string;
  expected_size_bytes: number;
  expected_chunks: number;
}

export interface IFileEndResponse {
  success: boolean;
  path: string;
  saved_bytes: number;
  status: "FILE_SAVED" | string;
  error?: string;
  message?: string;
}

export interface IStreamBatchFailure {
  i: number;
  e: string;
}

export interface ITransferStreamResponse {
  success: boolean;
  processed: number;
  saved: number;
  failed: IStreamBatchFailure[];
  resends?: number;
  ms?: number;
  link_baud?: number;
  t_recv?: number;
  t_open?: number;
  t_data?: number;
  t_close?: number;
  t_sd?: number;
  stalls?: number;
  heap?: number;
  error?: string;
  message?: string;
  retryable?: boolean;
  detail?: number;
}

export interface ITransferStatusResponse {
  success: boolean;
  transfer_id: string;
  status: "IDLE" | "STARTED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "ERROR" | string;
  total_files: number;
  files_started: number;
  files_saved: number;
  files_failed: number;
  current_file: string;
  current_file_bytes: number;
  current_file_size: number;
  folders_created: number;
  error?: string;
  message?: string;
}

export interface ITransferCompleteRequest {
  transfer_id: string;
}

export interface ITransferCompleteResponse {
  success: boolean;
  transfer_id?: string;
  status?: string;
  total_files?: number;
  files_saved?: number;
  files_failed?: number;
  folders_created?: number;
  total_bytes?: number;
  elapsed_ms?: number;
  error?: string;
  message?: string;
}

export interface ITransferCancelRequest {
  transfer_id: string;
}

export interface ITransferCancelResponse {
  success: boolean;
  message?: string;
  partial_deleted?: boolean;
  error?: string;
}

export interface ITransferErrorResponse {
  success: false;
  error:
    | "transfer_busy"
    | "invalid_path"
    | "file_too_large"
    | "file_not_open"
    | "chunk_out_of_order"
    | "chunk_offset_mismatch"
    | "sd_not_mounted"
    | "sd_write_failed"
    | "sd_full"
    | "stm32_timeout"
    | "stm32_flashing"
    | "transfer_incomplete"
    | "file_exists"
    | "no_transfer"
    | "crc_mismatch"
    | "login_required"
    | "wrong_pin"
    | "login_locked"
    | "journey_running"
    | string;
  message: string;
  retryable?: boolean;
  detail?: number;
}

export type FileTransferState = "pending" | "transferring" | "saved" | "failed";

export interface ITransferFileItem {
  id: string;
  path: string;
  sizeBytes: number;
  crc32?: number;
  chunksTotal: number;
  chunksSent: number;
  bytesLoaded?: number;
  status: FileTransferState;
  data: Uint8Array;
  error?: string;
}

export interface ITransferSummary {
  transferId: string;
  totalFiles: number;
  filesSaved: number;
  filesFailed: number;
  foldersCreated: number;
  totalBytes: number;
  bytesTransferred: number;
  durationMs: number;
  linkBaud?: number;
  resends?: number;
  failedFiles: Array<{ path: string; error: string }>;
}

export interface ITransferProgress {
  currentFileIndex: number;
  totalFiles: number;
  currentFilePath: string;
  currentFileSize: number;
  currentFileLoaded: number;
  currentChunkIndex: number;
  currentTotalChunks: number;
  overallBytesLoaded: number;
  overallBytesTotal: number;
  percentage: number;
  statusMessage: string;
  linkBaud?: number;
}

// ============================================================================
// STM32 Firmware Flashing, ESP OTA & Wi-Fi Settings
// ============================================================================

export type StmFlashState = "IDLE" | "FLASHING" | "DONE" | "FAILED" | string;
export type StmFlashPhase =
  | "queued"
  | "countdown"
  | "bootloader"
  | "erase"
  | "write"
  | "verify"
  | "start"
  | "done"
  | string;

export interface IStmFlashStartResponse {
  success: boolean;
  status?: string;
  size?: number;
  error?: string;
  message?: string;
}

export interface IStmFlashStatusResponse {
  success: boolean;
  state: StmFlashState;
  phase: StmFlashPhase;
  percent: number;
  done: number;
  total: number;
  elapsed_ms: number;
  pid: string;
  bootloader: string;
  addr: string;
  size: number;
  crc32: string;
  baud: number;
  verify: boolean;
  sectors_erased: number;
  blocks_written: number;
  blocks_skipped: number;
  retries: number;
  app_answered: boolean;
  app_firmware: string;
  message: string;
}

export interface IStmProbeResponse {
  success: boolean;
  status: "APP" | "BOOTLOADER" | string;
  pid: string;
  chip: string;
  bootloader: string;
  commands: string;
  read_protected: boolean;
  sp: string;
  reset: string;
  sync_tries: number;
  error?: string;
  message?: string;
}

export interface IStmRunResponse {
  success: boolean;
  status: string;
  message: string;
}

export interface IWifiSettingsResponse {
  success: boolean;
  ssid: string;
  password: string;
  default: boolean;
  default_ssid: string;
  clients: number;
  last_restart: string;
}

export interface IWifiSaveRequest {
  ssid?: string;
  password?: string;
}

export interface IGenericEspResponse {
  success: boolean;
  message?: string;
  error?: string;
  detail?: number;
}
