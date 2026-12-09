import { supabase } from "@/integrations/supabase/client";
import {
  deleteKioskVideoAd,
  uploadKioskVideoAd,
} from "@/integrations/supabase/storage";
import type { KioskVideoAd, KioskVideoAdRow } from "../types/kiosk.types";

const MAX_MP4_BYTES = 100 * 1024 * 1024; // 100 MB

export function validateMp4File(file: File): string | null {
  const isMp4Ext = file.name.toLowerCase().endsWith(".mp4");
  const isMp4Mime =
    file.type === "video/mp4" || file.type === "" || file.type === "application/mp4";

  if (!isMp4Ext && file.type !== "video/mp4") {
    return `"${file.name}" is not an MP4 video file (.mp4 required).`;
  }
  if (!isMp4Mime && !isMp4Ext) {
    return `"${file.name}" has unsupported video format (${file.type}).`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_MP4_BYTES) {
    return `"${file.name}" exceeds the 100 MB size limit.`;
  }
  return null;
}

export function createLocalKioskVideoAd(file: File, displayOrder: number): KioskVideoAd {
  const title = file.name.replace(/\.mp4$/i, "").replace(/[-_]+/g, " ").trim() || file.name;
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    fileName: file.name,
    localFile: file,
    localPreviewUrl: URL.createObjectURL(file),
    storagePath: null,
    publicUrl: null,
    isSaved: false,
    active: true,
    displayOrder,
  };
}

export async function fetchKioskVideoAds(routeId: string): Promise<KioskVideoAd[]> {
  if (!routeId) return [];
  const { data, error } = await supabase
    .from("kiosk_video_ads" as any)
    .select("*")
    .eq("route_id", routeId)
    .order("display_order", { ascending: true });

  if (error) {
    // Gracefully return empty if migration hasn't been applied yet
    console.warn("[kioskAdsApi] Could not load saved kiosk ads:", error.message);
    return [];
  }

  return ((data || []) as unknown as KioskVideoAdRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    fileName: row.file_name,
    localFile: null,
    localPreviewUrl: null,
    storagePath: row.storage_path,
    publicUrl: row.url,
    isSaved: true,
    active: row.active,
    displayOrder: row.display_order,
  }));
}

export async function saveKioskVideoAds(params: {
  ads: KioskVideoAd[];
  removedSavedAds: KioskVideoAd[];
  organizationId: string;
  routeId: string;
}): Promise<KioskVideoAd[]> {
  const { ads, removedSavedAds, organizationId, routeId } = params;

  // 1. Delete removed saved ads from DB and Storage
  for (const removed of removedSavedAds) {
    if (removed.isSaved) {
      await supabase.from("kiosk_video_ads" as any).delete().eq("id", removed.id);
      if (removed.storagePath) {
        try {
          await deleteKioskVideoAd(removed.storagePath);
        } catch (err) {
          console.warn("[kioskAdsApi] Storage cleanup warning:", err);
        }
      }
    }
  }

  // 2. Upload any new local MP4 files and upsert playlist order/active flags
  const savedList: KioskVideoAd[] = [];

  for (let i = 0; i < ads.length; i++) {
    const ad = ads[i];
    if (!ad.isSaved && ad.localFile) {
      const uploaded = await uploadKioskVideoAd(ad.localFile, organizationId, routeId);
      const { data: inserted, error } = await supabase
        .from("kiosk_video_ads" as any)
        .insert({
          organization_id: organizationId || null,
          route_id: routeId,
          title: ad.title,
          file_name: uploaded.fileName,
          storage_path: uploaded.storagePath,
          url: uploaded.fileUrl,
          display_order: i,
          active: ad.active,
        } as any)
        .select("*")
        .single();

      if (error) {
        throw new Error(`Failed to save video ad "${ad.title}": ${error.message}`);
      }

      if (ad.localPreviewUrl) {
        URL.revokeObjectURL(ad.localPreviewUrl);
      }

      const row = inserted as unknown as KioskVideoAdRow;
      savedList.push({
        id: row.id,
        title: row.title,
        fileName: row.file_name,
        localFile: null,
        localPreviewUrl: null,
        storagePath: row.storage_path,
        publicUrl: row.url,
        isSaved: true,
        active: row.active,
        displayOrder: row.display_order,
      });
    } else if (ad.isSaved) {
      const { error } = await supabase
        .from("kiosk_video_ads" as any)
        .update({
          title: ad.title,
          display_order: i,
          active: ad.active,
        } as any)
        .eq("id", ad.id);

      if (error) {
        throw new Error(`Failed to update video ad "${ad.title}": ${error.message}`);
      }

      savedList.push({
        ...ad,
        displayOrder: i,
      });
    }
  }

  return savedList;
}
