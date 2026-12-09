import { supabase } from "./client";

export const STORAGE_BUCKETS = {
  AUDIOS: "audios",
  STOPS: "stops",
  STAGE_AUDIOS: "stage-audios",
  KIOSK_ADS: "kiosk-ads",
} as const;

export interface UploadResult {
  fileUrl: string;
  size: number;
}

export async function uploadStopAudioFile(
  file: File,
  stopId: string
): Promise<UploadResult> {
  const filePath = `${stopId}/${Date.now()}-${file.name}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKETS.STOPS)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: true,
    });

  if (uploadError) {
    throw new Error(`Failed to upload audio file to storage: ${uploadError.message}`);
  }

  const { data: urlData } = supabase.storage
    .from(STORAGE_BUCKETS.STOPS)
    .getPublicUrl(filePath);

  return {
    fileUrl: urlData.publicUrl,
    size: file.size,
  };
}

export async function uploadGenericAudio(
  file: File,
  folderPath: string
): Promise<UploadResult> {
  const fileExt = file.name.split(".").pop();
  const fileName = `${Date.now()}.${fileExt}`;
  const filePath = `${folderPath}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKETS.AUDIOS)
    .upload(filePath, file);

  if (uploadError) {
    throw new Error(`Failed to upload audio to bucket: ${uploadError.message}`);
  }

  const { data } = supabase.storage
    .from(STORAGE_BUCKETS.AUDIOS)
    .getPublicUrl(filePath);

  return {
    fileUrl: data.publicUrl,
    size: file.size,
  };
}

export async function deleteStopAudioFile(
  fileUrl: string,
  stopId: string
): Promise<void> {
  const path = fileUrl.split("/").pop();
  if (!path) return;

  const { error: deleteError } = await supabase.storage
    .from(STORAGE_BUCKETS.STOPS)
    .remove([`${stopId}/${path}`]);

  if (deleteError) {
    throw new Error(`Failed to delete audio file: ${deleteError.message}`);
  }
}

export interface SloganAudioUploadResult {
  fileUrl: string;
  fileName: string;
  storagePath: string;
  size: number;
}

/**
 * Uploads an on-demand slogan audio file into the 'audios' bucket under `slogans/`.
 */
export async function uploadSloganAudioFile(
  file: File
): Promise<SloganAudioUploadResult> {
  const safeName = file.name.replace(/[^\w.-]/g, "-") || `slogan-${Date.now()}.mp3`;
  const storagePath = `slogans/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKETS.AUDIOS)
    .upload(storagePath, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: file.type || "audio/mpeg",
    });

  if (uploadError) {
    throw new Error(`Failed to upload slogan audio to storage: ${uploadError.message}`);
  }

  const { data } = supabase.storage
    .from(STORAGE_BUCKETS.AUDIOS)
    .getPublicUrl(storagePath);

  return {
    fileUrl: data.publicUrl,
    fileName: safeName,
    storagePath,
    size: file.size,
  };
}

/**
 * Deletes an audio file from the 'audios' bucket by its storage path.
 */
export async function deleteAudioFromAudiosBucket(
  storagePath: string
): Promise<void> {
  const trimmed = storagePath.trim();
  if (!trimmed) return;

  const { error: deleteError } = await supabase.storage
    .from(STORAGE_BUCKETS.AUDIOS)
    .remove([trimmed]);

  if (deleteError) {
    throw new Error(`Failed to delete slogan audio from storage: ${deleteError.message}`);
  }
}

export interface KioskVideoUploadResult {
  fileUrl: string;
  fileName: string;
  storagePath: string;
  size: number;
}

/**
 * Uploads an MP4 video advertisement file into the 'kiosk-ads' bucket.
 */
export async function uploadKioskVideoAd(
  file: File,
  organizationId: string,
  routeId: string
): Promise<KioskVideoUploadResult> {
  const safeName = file.name.replace(/[^\w.-]/g, "-") || `ad-${Date.now()}.mp4`;
  const orgSegment = organizationId || "global";
  const routeSegment = routeId || "unassigned";
  const storagePath = `${orgSegment}/${routeSegment}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKETS.KIOSK_ADS)
    .upload(storagePath, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: file.type || "video/mp4",
    });

  if (uploadError) {
    throw new Error(`Failed to upload video ad to storage: ${uploadError.message}`);
  }

  const { data } = supabase.storage
    .from(STORAGE_BUCKETS.KIOSK_ADS)
    .getPublicUrl(storagePath);

  return {
    fileUrl: data.publicUrl,
    fileName: safeName,
    storagePath,
    size: file.size,
  };
}

/**
 * Deletes an MP4 video advertisement from the 'kiosk-ads' bucket by its storage path.
 */
export async function deleteKioskVideoAd(storagePath: string): Promise<void> {
  const trimmed = storagePath.trim();
  if (!trimmed) return;

  const { error: deleteError } = await supabase.storage
    .from(STORAGE_BUCKETS.KIOSK_ADS)
    .remove([trimmed]);

  if (deleteError) {
    throw new Error(`Failed to delete video ad from storage: ${deleteError.message}`);
  }
}

