import axios from "axios";
import type {
  IGenericEspResponse,
  IMicrocontrollerStatus,
  IStmFlashStartResponse,
  IStmFlashStatusResponse,
  IStmImageSummary,
  IStmProbeResponse,
  IStmRunResponse,
  IWifiSaveRequest,
  IWifiSettingsResponse,
} from "../types/wifiTransfer";
import {
  appendHardwareTokenQuery,
  buildHardwareHeaders,
  extractHardwareError,
  formatBaseUrl,
  HardwareApiError,
} from "./wifiTransferService";

const FIRMWARE_UPLOAD_TIMEOUT_MS = 180000;
const CONTROL_TIMEOUT_MS = 15000;
const STATUS_POLL_TIMEOUT_MS = 5000;

export async function pingHardware(
  ipOrUrl: string,
  token?: string | null
): Promise<IMicrocontrollerStatus> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.get<Record<string, unknown>>(
      appendHardwareTokenQuery(`${baseUrl}/api/ping`, token),
      {
        timeout: 3000,
      }
    );
    const data = response.data || {};
    return {
      ...data,
      device_id: String(data.device_id || data.deviceId || "PAS"),
      firmware: data.firmware ? String(data.firmware) : undefined,
      wifi_status: String(data.wifi_status || "online"),
      stm32_status: String(data.stm32_status || "unknown"),
      login_required: Boolean(data.login_required),
    };
  } catch (err: unknown) {
    throw extractHardwareError(err, "ESP did not answer ping.");
  }
}

// ============================================================================
// STM32 (PAS) Firmware Operations
// ============================================================================

export async function getStmImageInfo(
  ipOrUrl: string,
  token?: string | null
): Promise<IStmImageSummary & { success: boolean }> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.get<IStmImageSummary & { success: boolean }>(
      appendHardwareTokenQuery(`${baseUrl}/api/stm/image`, token),
      {
        timeout: STATUS_POLL_TIMEOUT_MS,
        headers: { Accept: "application/json" },
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to read staged STM32 image.");
  }
}

export async function uploadStmImage(
  ipOrUrl: string,
  file: File,
  options?: {
    token?: string | null;
    force?: boolean;
    signal?: AbortSignal;
    onProgress?: (loaded: number, total: number) => void;
  }
): Promise<IStmImageSummary & { success: boolean }> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  const params = new URLSearchParams({ name: file.name });
  if (options?.force) {
    params.set("force", "1");
  }
  try {
    const buf = await file.arrayBuffer();
    const response = await axios.post<IStmImageSummary & { success: boolean }>(
      `${baseUrl}/api/stm/image?${params.toString()}`,
      buf,
      {
        timeout: FIRMWARE_UPLOAD_TIMEOUT_MS,
        signal: options?.signal,
        headers: buildHardwareHeaders(options?.token, {
          "Content-Type": "application/octet-stream",
        }),
        onUploadProgress: (evt) => {
          options?.onProgress?.(evt.loaded, evt.total || file.size);
        },
      }
    );
    return response.data;
  } catch (err: unknown) {
    if (axios.isCancel(err) || options?.signal?.aborted) {
      throw new HardwareApiError("STM32 image upload cancelled.", {
        code: "cancelled",
        cause: err,
      });
    }
    throw extractHardwareError(err, "Failed to upload STM32 firmware image.");
  }
}

export async function startStmFlash(
  ipOrUrl: string,
  options?: {
    token?: string | null;
    verify?: boolean;
    baud?: number;
    force?: boolean;
  }
): Promise<IStmFlashStartResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  const params = new URLSearchParams({
    verify: options?.verify === false ? "0" : "1",
    baud: String(options?.baud || 115200),
  });
  if (options?.force) {
    params.set("force", "1");
  }
  try {
    const response = await axios.post<IStmFlashStartResponse>(
      `${baseUrl}/api/stm/flash?${params.toString()}`,
      undefined,
      {
        timeout: CONTROL_TIMEOUT_MS,
        headers: buildHardwareHeaders(options?.token),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to start STM32 flash job.");
  }
}

export async function cancelStmFlash(
  ipOrUrl: string,
  token?: string | null
): Promise<IGenericEspResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IGenericEspResponse>(
      `${baseUrl}/api/stm/flash/cancel`,
      undefined,
      {
        timeout: STATUS_POLL_TIMEOUT_MS,
        headers: buildHardwareHeaders(token),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to cancel STM32 flash.");
  }
}

export async function getStmFlashStatus(
  ipOrUrl: string,
  token?: string | null
): Promise<IStmFlashStatusResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.get<IStmFlashStatusResponse>(
      appendHardwareTokenQuery(`${baseUrl}/api/stm/flash/status`, token),
      {
        timeout: STATUS_POLL_TIMEOUT_MS,
        headers: { Accept: "application/json" },
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to read STM32 flash status.");
  }
}

export async function probeStm32(
  ipOrUrl: string,
  token?: string | null,
  baud = 115200
): Promise<IStmProbeResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IStmProbeResponse>(
      `${baseUrl}/api/stm/probe?baud=${baud}`,
      undefined,
      {
        timeout: CONTROL_TIMEOUT_MS,
        headers: buildHardwareHeaders(token),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to probe STM32 bootloader.");
  }
}

export async function bootHoldStm32(
  ipOrUrl: string,
  token?: string | null,
  baud = 115200
): Promise<IStmProbeResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IStmProbeResponse>(
      `${baseUrl}/api/stm/boot?baud=${baud}`,
      undefined,
      {
        timeout: CONTROL_TIMEOUT_MS,
        headers: buildHardwareHeaders(token),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to hold STM32 in bootloader mode.");
  }
}

export async function resetStm32App(
  ipOrUrl: string,
  token?: string | null
): Promise<IStmRunResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IStmRunResponse>(
      `${baseUrl}/api/stm/run`,
      undefined,
      {
        timeout: CONTROL_TIMEOUT_MS,
        headers: buildHardwareHeaders(token),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to reset STM32 into application mode.");
  }
}

// ============================================================================
// ESP Firmware OTA & Restart
// ============================================================================

export async function uploadEspOta(
  ipOrUrl: string,
  file: File,
  options?: {
    token?: string | null;
    signal?: AbortSignal;
    onProgress?: (loaded: number, total: number) => void;
  }
): Promise<IGenericEspResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const buf = await file.arrayBuffer();
    const response = await axios.post<IGenericEspResponse>(
      `${baseUrl}/api/esp/ota`,
      buf,
      {
        timeout: FIRMWARE_UPLOAD_TIMEOUT_MS,
        signal: options?.signal,
        headers: buildHardwareHeaders(options?.token, {
          "Content-Type": "application/octet-stream",
        }),
        onUploadProgress: (evt) => {
          options?.onProgress?.(evt.loaded, evt.total || file.size);
        },
      }
    );
    return response.data;
  } catch (err: unknown) {
    if (axios.isCancel(err) || options?.signal?.aborted) {
      throw new HardwareApiError("ESP OTA upload cancelled.", {
        code: "cancelled",
        cause: err,
      });
    }
    throw extractHardwareError(err, "ESP OTA update failed.");
  }
}

export async function restartEspModule(
  ipOrUrl: string,
  token?: string | null
): Promise<IGenericEspResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IGenericEspResponse>(
      `${baseUrl}/api/esp/restart`,
      undefined,
      {
        timeout: 8000,
        headers: buildHardwareHeaders(token),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to restart ESP Wi-Fi module.");
  }
}

// ============================================================================
// Wi-Fi AP Settings
// ============================================================================

export async function getWifiSettings(
  ipOrUrl: string,
  token?: string | null
): Promise<IWifiSettingsResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.get<IWifiSettingsResponse>(
      appendHardwareTokenQuery(`${baseUrl}/api/wifi`, token),
      {
        timeout: STATUS_POLL_TIMEOUT_MS,
        headers: { Accept: "application/json" },
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to load Wi-Fi AP settings.");
  }
}

export async function saveWifiApSettings(
  ipOrUrl: string,
  payload: IWifiSaveRequest,
  token?: string | null
): Promise<IGenericEspResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IGenericEspResponse>(
      `${baseUrl}/api/wifi/ap`,
      payload,
      {
        timeout: 10000,
        headers: buildHardwareHeaders(token, {
          "Content-Type": "application/json",
        }),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to update Wi-Fi AP settings.");
  }
}

export async function restoreDefaultWifiSettings(
  ipOrUrl: string,
  token?: string | null
): Promise<IGenericEspResponse> {
  const baseUrl = formatBaseUrl(ipOrUrl);
  try {
    const response = await axios.post<IGenericEspResponse>(
      `${baseUrl}/api/wifi/default`,
      undefined,
      {
        timeout: 10000,
        headers: buildHardwareHeaders(token),
      }
    );
    return response.data;
  } catch (err: unknown) {
    throw extractHardwareError(err, "Failed to restore default Wi-Fi settings.");
  }
}
