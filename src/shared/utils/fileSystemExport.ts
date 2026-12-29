import { saveAs } from "file-saver";
import JSZip from "jszip";

/** The parts of FileSystemFileHandle used here (not in the TypeScript DOM library for the picker). */
export interface ZipSaveTarget {
  createWritable(): Promise<{
    write(data: Blob): Promise<void>;
    close(): Promise<void>;
  }>;
  remove?(): Promise<void>;
}

type SaveFilePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<ZipSaveTarget>;

/**
 * Asks where to save the ZIP. Call it right after the click, before any request: the browser
 * refuses the window later. Returns null when the browser has no such window (Firefox, Safari).
 * Throws an AbortError when the user cancels.
 */
export async function pickZipSaveTarget(
  suggestedName: string
): Promise<ZipSaveTarget | null> {
  const picker = (globalThis as { showSaveFilePicker?: SaveFilePicker })
    .showSaveFilePicker;
  if (!picker) return null;
  try {
    return await picker({
      suggestedName,
      types: [{ description: "ZIP file", accept: { "application/zip": [".zip"] } }],
    });
  } catch (error) {
    if (isSaveCancelled(error)) throw error;
    return null;
  }
}

/** True when the user closed the save window without choosing a file. */
export function isSaveCancelled(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === "AbortError";
}

/** Removes the empty file that the save window created, when the export failed. */
export async function discardZipSaveTarget(target: ZipSaveTarget | null): Promise<void> {
  try {
    await target?.remove?.();
  } catch {
    // an empty file stays behind, nothing else is lost
  }
}

/**
 * Saves the export ZIP to the chosen file, or as a normal browser download without one.
 */
export async function writeZipToDirectoryOrFallback(
  blob: Blob,
  fallbackZipName: string,
  target: ZipSaveTarget | null = null
): Promise<{ success: boolean; savedAsFolder: boolean }> {
  if (target) {
    const writable = await target.createWritable();
    await writable.write(blob);
    await writable.close();
  } else {
    saveAs(blob, fallbackZipName);
  }
  return { success: true, savedAsFolder: false };
}

export const EXPORT_BATCH_SIZE = 10;

/**
 * Builds a human-readable message from an export request failure.
 */
export async function getExportErrorMessage(error: unknown): Promise<string> {
  const err = error as {
    isAxiosError?: boolean;
    code?: string;
    message?: string;
    response?: { status: number; data?: unknown };
  };
  const response = err?.response;
  if (!response) {
    if (!err?.isAxiosError) {
      return err?.message || "Unexpected error while preparing the export file.";
    }
    if (err?.code === "ECONNABORTED") {
      return "The export server took too long to respond. Please try again.";
    }
    return "Could not reach the export server. Check your network connection and try again.";
  }

  let serverMessage: string;
  const data = response.data;
  try {
    const text =
      data instanceof Blob
        ? await data.text()
        : typeof data === "string"
        ? data
        : JSON.stringify(data ?? "");
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed?.errors) && parsed.errors.length > 0) {
        serverMessage = parsed.errors.join("; ");
      } else {
        serverMessage = parsed?.message || parsed?.error || parsed?.title || "";
      }
    } catch {
      serverMessage = text;
    }
  } catch {
    serverMessage = "";
  }
  serverMessage = serverMessage.trim().slice(0, 500);

  const status = response.status;
  const reason =
    status === 400
      ? "The server rejected the route data"
      : status === 401 || status === 403
      ? "You are not authorized to export these routes"
      : status === 404
      ? "The export service was not found"
      : status === 413
      ? "Too much route data in one request"
      : status === 422
      ? "PAS validation failed"
      : status >= 500
      ? "The export server encountered an error"
      : `Request failed (HTTP ${status})`;

  return serverMessage ? `${reason}: ${serverMessage}` : `${reason} (HTTP ${status}).`;
}

/**
 * Posts routes to the export API in batches and merges the returned ZIPs into one.
 */
export async function exportRoutesInBatches<T>(
  routes: T[],
  postBatch: (batch: T[]) => Promise<Blob>,
  batchSize: number = EXPORT_BATCH_SIZE
): Promise<Blob> {
  if (routes.length <= batchSize) return postBatch(routes);

  const merged = new JSZip();
  for (let start = 0, part = 1; start < routes.length; start += batchSize, part++) {
    const batchZip = await JSZip.loadAsync(
      await postBatch(routes.slice(start, start + batchSize))
    );
    for (const entry of Object.values(batchZip.files)) {
      if (entry.dir) continue;
      const data = await entry.async("uint8array");
      merged.file(
        merged.file(entry.name) ? `part-${part}/${entry.name}` : entry.name,
        data
      );
    }
  }
  return merged.generateAsync({ type: "blob" });
}

