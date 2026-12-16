import { supabase } from "@/integrations/supabase/client";
import {
  deleteStopAudioFile,
  uploadStopAudioFile,
} from "@/integrations/supabase/storage";
import {
  generateAndUploadStopAudio,
  type SynthesizeOptions,
} from "./edgeTtsService";
import type { IStop, IStopWithAudio, IStopCreate, IStopAudio } from "@/shared/types/stop";

export interface StopScopeOptions {
  depotId?: string | null;
  organizationId?: string | null;
  createdBy?: string | null;
  isPersonalScope?: boolean;
}

const STOP_SELECT_COLUMNS = `*,
  stop_audios (
    id,
    url,
    file_name,
    file_size
  )`;

export function isMissingStopPersonalSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code || "");
  const message = String((error as { message?: unknown }).message || "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("created_by")
  );
}

/**
 * Fetches transit stops for either a depot scope or a standalone regular customer's personal scope.
 */
export async function fetchScopedStops(
  scope: StopScopeOptions
): Promise<IStopWithAudio[]> {
  const { depotId, organizationId, createdBy, isPersonalScope } = scope;

  if (depotId) {
    let query = supabase
      .from("stops")
      .select(STOP_SELECT_COLUMNS)
      .eq("depot_id", depotId)
      .order("created_at", { ascending: false });

    if (organizationId) {
      query = query.eq("organization_id", organizationId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as IStopWithAudio[];
  }

  if (!isPersonalScope || !createdBy) {
    return [];
  }

  const { data, error } = await supabase
    .from("stops")
    .select(STOP_SELECT_COLUMNS)
    .is("depot_id", null)
    .is("organization_id", null)
    .eq("created_by", createdBy)
    .order("created_at", { ascending: false });

  if (error && isMissingStopPersonalSchemaError(error)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("stops")
      .select(STOP_SELECT_COLUMNS)
      .is("depot_id", null)
      .is("organization_id", null)
      .order("created_at", { ascending: false });

    if (fallbackError) throw fallbackError;
    return (fallbackData || []) as IStopWithAudio[];
  }

  if (error) throw error;
  return (data || []) as IStopWithAudio[];
}

/**
 * Generates an audio announcement file for a stop using Microsoft Edge TTS and saves it in Supabase
 */
export async function generateStopAudio(
  text: string,
  stopId: string,
  options: SynthesizeOptions = {}
) {
  if (!text.trim() || !stopId) {
    throw new Error("Text and stopId are required for audio generation");
  }
  return await generateAndUploadStopAudio(text, stopId, options);
}

/**
 * Deletes a stop audio record from the stop_audios table
 */
export async function deleteStopAudioRecord(stopAudioId: string): Promise<void> {
  const { error } = await supabase
    .from("stop_audios")
    .delete()
    .match({ id: stopAudioId });

  if (error) {
    throw new Error(`Failed to delete stop audio: ${error.message}`);
  }
}

/**
 * Deletes an audio file from the Supabase storage bucket
 */
export async function deleteAudioStorageFile(fileUrl: string, stopId: string): Promise<void> {
  const fileName = fileUrl.split("/").pop();
  if (!fileName) {
    throw new Error("Invalid audio file URL");
  }
  await deleteStopAudioFile(stopId, fileName);
}

/**
 * Deletes both storage file and database record for a stop audio
 */
export async function deleteAudioFileAndRecord(
  fileUrl: string,
  stopId: string,
  stopAudioId?: string
): Promise<void> {
  if (fileUrl) {
    try {
      await deleteAudioStorageFile(fileUrl, stopId);
    } catch (err) {
      console.warn("Storage deletion warning:", err);
    }
  }

  if (stopAudioId) {
    await deleteStopAudioRecord(stopAudioId);
  }
}

/**
 * Cascades stop deletion: removes audio file, audio record, and stop record
 */
export async function deleteStopCascade(
  stopId: string,
  fileUrl?: string,
  stopAudioId?: string
): Promise<void> {
  if (fileUrl) {
    await deleteAudioFileAndRecord(fileUrl, stopId, stopAudioId);
  } else if (stopAudioId) {
    await deleteStopAudioRecord(stopAudioId);
  }

  const { error } = await supabase.from("stops").delete().match({ id: stopId });
  if (error) {
    throw new Error(`Failed to delete stop: ${error.message}`);
  }
}

/**
 * Bulk generates audio for a list of stops
 */
export async function generateBulkStopAudio(
  stops: IStopWithAudio[],
  onProgress?: (current: number, total: number) => void
): Promise<{ successCount: number; total: number; failed: string[] }> {
  let successCount = 0;
  const failed: string[] = [];

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    onProgress?.(i + 1, stops.length);
    try {
      if (s.name && s.id) {
        await generateAndUploadStopAudio(s.name, s.id);
        successCount++;
      }
    } catch (e: any) {
      console.warn(`Failed audio generation for ${s.name}:`, e);
      failed.push(s.name);
    }
  }

  return { successCount, total: stops.length, failed };
}

/**
 * Bulk deletes all stops belonging to a depot
 */
export async function deleteAllStopsForDepot(depotId: string): Promise<void> {
  const { error } = await supabase.from("stops").delete().eq("depot_id", depotId);
  if (error) {
    throw new Error(`Failed to delete all stops: ${error.message}`);
  }
}

export async function deleteAllStopsForUser(createdBy: string): Promise<void> {
  const { error } = await supabase
    .from("stops")
    .delete()
    .is("depot_id", null)
    .is("organization_id", null)
    .eq("created_by", createdBy);
  if (error) {
    throw new Error(`Failed to delete all stops: ${error.message}`);
  }
}

/**
 * Bulk deletes selected stops by their IDs and cleans up any linked audio files
 */
export async function deleteSelectedStops(
  stopIds: string[],
  stopsList?: IStopWithAudio[]
): Promise<void> {
  if (!stopIds.length) return;

  if (stopsList && stopsList.length > 0) {
    const toDelete = stopsList.filter((s) => stopIds.includes(s.id));
    await Promise.allSettled(
      toDelete.map((s) => {
        const audio = Array.isArray(s.stop_audios) ? s.stop_audios[0] : s.stop_audios;
        if (audio?.url) {
          return deleteAudioFileAndRecord(audio.url, s.id, audio.id);
        }
        return Promise.resolve();
      })
    );
  }

  const { error } = await supabase.from("stops").delete().in("id", stopIds);
  if (error) {
    throw new Error(`Failed to delete selected stops: ${error.message}`);
  }
}

/**
 * Generates CSV string for stops
 */
export function exportStopsToCSV(stops: IStop[]): string {
  const headers = [
    "Stop Name",
    "Kannada Name",
    "Down Latitude",
    "Down Longitude",
    "Up Latitude",
    "Up Longitude",
  ];

  const rows = stops.map((s) => [
    `"${(s.name || "").replace(/"/g, '""')}"`,
    `"${((s as any).name_kn || "").replace(/"/g, '""')}"`,
    s.down_latitude ?? "",
    s.down_longitude ?? "",
    s.up_latitude ?? "",
    s.up_longitude ?? "",
  ]);

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
}

/**
 * Parses stops from CSV content
 */
export function parseStopsFromCSV(
  csvText: string,
  depotId: string | null,
  organizationId: string | null,
  createdBy?: string | null
): IStopCreate[] {
  const lines = csvText.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) {
    throw new Error("CSV file contains no records");
  }

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase().replace(/"/g, ""));
  const nameIndex = headers.findIndex((h) => h.includes("stop name") || h === "name");
  const nameKnIndex = headers.findIndex((h) => h.includes("kannada"));
  const downLatIndex = headers.findIndex((h) => h.includes("down latitude") || h === "down_lat");
  const downLonIndex = headers.findIndex((h) => h.includes("down longitude") || h === "down_lon");
  const upLatIndex = headers.findIndex((h) => h.includes("up latitude") || h === "up_lat");
  const upLonIndex = headers.findIndex((h) => h.includes("up longitude") || h === "up_lon");

  if (nameIndex === -1) {
    throw new Error("CSV must contain a 'Stop Name' column");
  }

  const stopsToInsert: IStopCreate[] = [];
  for (let i = 1; i < lines.length; i++) {
    const row =
      lines[i].match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g)?.map((val) => val.replace(/^"|"$/g, "").trim()) ||
      lines[i].split(",").map((v) => v.trim());
    const name = row[nameIndex];
    if (!name) continue;

    stopsToInsert.push({
      name,
      name_kn: nameKnIndex !== -1 ? row[nameKnIndex] || undefined : undefined,
      down_latitude: downLatIndex !== -1 && row[downLatIndex] ? row[downLatIndex] : undefined,
      down_longitude: downLonIndex !== -1 && row[downLonIndex] ? row[downLonIndex] : undefined,
      up_latitude: upLatIndex !== -1 && row[upLatIndex] ? row[upLatIndex] : undefined,
      up_longitude: upLonIndex !== -1 && row[upLonIndex] ? row[upLonIndex] : undefined,
      depot_id: depotId,
      organization_id: organizationId,
      ...(createdBy ? { created_by: createdBy } : {}),
    });
  }

  if (stopsToInsert.length === 0) {
    throw new Error("No valid stops found in CSV");
  }

  return stopsToInsert;
}

/**
 * Imports parsed stops from CSV and inserts into database
 */
export async function importStopsFromCSV(
  csvText: string,
  depotId: string | null,
  organizationId: string | null,
  createdBy?: string | null
): Promise<number> {
  const stopsToInsert = parseStopsFromCSV(csvText, depotId, organizationId, createdBy);
  const { error } = await supabase.from("stops").insert(stopsToInsert);
  if (error) throw error;
  return stopsToInsert.length;
}

/**
 * Uploads an audio file (.mp3, .wav) for a stop and inserts a record into stop_audios
 */
export async function uploadStopAudio(
  file: File,
  stopId: string
): Promise<IStopAudio> {
  if (!file || !stopId) {
    throw new Error("File and stopId are required for audio upload");
  }

  // 1. Upload to Supabase Storage bucket 'stops'
  const { fileUrl, size } = await uploadStopAudioFile(file, stopId);

  // 2. Insert metadata record in stop_audios table
  const { data, error } = await supabase
    .from("stop_audios")
    .insert([
      {
        stop_id: stopId,
        url: fileUrl,
        file_name: file.name,
        file_size: size,
      },
    ])
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to save stop audio record: ${error.message}`);
  }

  return data as IStopAudio;
}

/**
 * Checks if an active stop with the given name already exists in the same depot
 */
export async function checkStopNameDuplicate(
  name: string,
  depotIdOrScope: string | { depotId?: string | null; createdBy?: string | null },
  excludeId?: string
): Promise<boolean> {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return false;

  const scope =
    typeof depotIdOrScope === "string"
      ? { depotId: depotIdOrScope }
      : depotIdOrScope;

  if (!scope.depotId && !scope.createdBy) return false;

  let query = supabase.from("stops").select("id, name");
  if (scope.depotId) {
    query = query.eq("depot_id", scope.depotId);
  } else if (scope.createdBy) {
    query = query
      .is("depot_id", null)
      .is("organization_id", null)
      .eq("created_by", scope.createdBy);
  }

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data, error } = await query;
  if (error) {
    console.warn("Stop duplicate check error:", error);
    return false;
  }

  return (data || []).some(
    (s: { name?: string | null }) => s.name?.trim().toLowerCase() === trimmed
  );
}

