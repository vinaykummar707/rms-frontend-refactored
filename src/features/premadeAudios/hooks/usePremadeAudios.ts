import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  deletePremadeAudio,
  uploadPremadeAudioFile,
  generateAndUploadPremadeAudio,
  updatePremadeAudio,
} from "../services/premadeAudioService";
import type { SynthesizeOptions } from "@/features/stops/services/edgeTtsService";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import { notify } from "@/core/notifications/notificationService";

export type PremadeAudioScopeFilter = "all" | "global" | "org" | "personal";

export interface UsePremadeAudiosOptions {
  organizationId?: string | null;
  createdByIds?: string[];
  scope?: PremadeAudioScopeFilter;
  includeOrganization?: boolean;
  skip?: boolean;
}

export function usePremadeAudios(options: UsePremadeAudiosOptions = {}) {
  const {
    organizationId = null,
    createdByIds = [],
    scope = "all",
    includeOrganization = true,
    skip = false,
  } = options;
  const ownerIdsKey = createdByIds.filter(Boolean).join(",");
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = useState("");
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Audio Playback Player Reference
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const getAudioElement = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingAudioUrl(null);
      audioRef.current.onerror = () => setPlayingAudioUrl(null);
    }
    return audioRef.current;
  }, []);

  const playAudio = useCallback(
    (url: string) => {
      const audio = getAudioElement();
      if (!audio) return;

      if (playingAudioUrl === url) {
        audio.pause();
        setPlayingAudioUrl(null);
        return;
      }

      audio.src = url;
      audio
        .play()
        .then(() => setPlayingAudioUrl(url))
        .catch((err) => {
          console.warn("[usePremadeAudios] Playback failed:", err);
          setPlayingAudioUrl(null);
        });
    },
    [getAudioElement, playingAudioUrl]
  );

  const stopAudio = useCallback(() => {
    const audio = getAudioElement();
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
    }
    setPlayingAudioUrl(null);
  }, [getAudioElement]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
      }
    };
  }, []);

  const isQuerySkipped = Boolean(
    skip ||
      (scope === "org" && !organizationId) ||
      (scope === "personal" && createdByIds.length === 0)
  );

  // Fetch premade audios ordered by created_at DESC within tenant scope
  const {
    data: premadeAudioList,
    isLoading,
    refetch,
    error,
  } = useQuery<IPremadeAudio[]>({
    queryKey: [
      "premade_audios",
      {
        scope,
        organizationId: organizationId || null,
        ownerIdsKey: scope === "personal" ? ownerIdsKey : null,
        includeOrganization,
      },
    ],
    queryFn: async () => {
      const baseTable = supabase.from("premade_audios");
      let query = (
        includeOrganization
          ? baseTable.select("*, organization:organizations(id, name)")
          : baseTable.select("*")
      ).order("created_at", { ascending: false });

      if (scope === "global") {
        query = query.is("organization_id", null).is("created_by", null);
      } else if (scope === "personal" && createdByIds.length > 0) {
        query = query.is("organization_id", null).in("created_by", createdByIds);
      } else if (scope === "org" && organizationId) {
        query = query.eq("organization_id", organizationId);
      } else if (scope === "all" && organizationId) {
        query = query.or(
          `organization_id.is.null,organization_id.eq.${organizationId}`
        );
      } else if (scope === "all" && !organizationId) {
        query = query.is("organization_id", null);
      }

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;
      return (data as unknown as IPremadeAudio[]) || [];
    },
    enabled: !isQuerySkipped,
  });

  const audios: IPremadeAudio[] = useMemo(() => {
    return premadeAudioList || [];
  }, [premadeAudioList]);

  // Filtered audios by search term (reference_text, announcement_text, file_name, language, voice, org)
  const filteredAudios = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return audios;

    return audios.filter(
      (a) =>
        a.reference_text.toLowerCase().includes(q) ||
        (a.announcement_text && a.announcement_text.toLowerCase().includes(q)) ||
        a.file_name.toLowerCase().includes(q) ||
        (a.language && a.language.toLowerCase().includes(q)) ||
        (a.voice && a.voice.toLowerCase().includes(q)) ||
        (a.organization?.name && a.organization.name.toLowerCase().includes(q))
    );
  }, [audios, searchTerm]);

  const invalidateAndRefetch = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["premade_audios"] });
    await refetch();
  }, [queryClient, refetch]);

  // Upload an audio file with reference text & optional announcement text
  const handleUpload = async (
    file: File,
    referenceText: string,
    metadata?: {
      announcementText?: string;
      language?: string;
      voice?: string;
      speed?: string;
      createdBy?: string;
      organizationId?: string | null;
    }
  ) => {
    try {
      setIsUploading(true);
      const targetOrgId =
        metadata && "organizationId" in metadata
          ? metadata.organizationId ?? null
          : organizationId ?? null;
      const created = await uploadPremadeAudioFile(file, referenceText, {
        ...metadata,
        organizationId: targetOrgId,
      });
      notify.success(`Premade audio "${created.reference_text}" saved successfully!`);
      await invalidateAndRefetch();
      return created;
    } catch (err: unknown) {
      notify.error(
        err instanceof Error ? err.message : "Failed to upload premade audio."
      );
      throw err;
    } finally {
      setIsUploading(false);
    }
  };

  // Generate with Edge-TTS using spoken announcement text, and save with reference text
  const handleGenerate = async (
    announcementText: string,
    referenceText: string,
    ttsOptions?: SynthesizeOptions,
    createdBy?: string,
    targetOrganizationId?: string | null
  ) => {
    try {
      setIsGenerating(true);
      notify.info(`Generating audio announcement for "${referenceText}"...`);
      const resolvedOrgId =
        targetOrganizationId !== undefined
          ? targetOrganizationId
          : organizationId ?? null;
      const created = await generateAndUploadPremadeAudio(
        announcementText,
        referenceText,
        ttsOptions,
        createdBy,
        resolvedOrgId
      );
      notify.success(`Premade audio "${created.reference_text}" generated and saved!`);
      await invalidateAndRefetch();
      return created;
    } catch (err: unknown) {
      notify.error(
        err instanceof Error ? err.message : "Failed to generate premade audio."
      );
      throw err;
    } finally {
      setIsGenerating(false);
    }
  };

  // Update existing premade audio record
  const handleUpdate = async (
    id: string,
    payload: {
      referenceText: string;
      announcementText?: string;
      file?: File | null;
      language?: string;
      voice?: string;
      speed?: string;
    },
    existingAudio?: IPremadeAudio
  ) => {
    try {
      setIsUploading(true);
      const updated = await updatePremadeAudio(id, payload, existingAudio);
      notify.success(`Updated premade audio "${updated.reference_text}"`);
      await invalidateAndRefetch();
      return updated;
    } catch (err: unknown) {
      notify.error(
        err instanceof Error ? err.message : "Failed to update premade audio."
      );
      throw err;
    } finally {
      setIsUploading(false);
    }
  };

  // Delete audio from storage & database (hard delete)
  const handleDelete = async (audio: IPremadeAudio) => {
    try {
      setIsDeleting(true);
      stopAudio();
      await deletePremadeAudio(audio);
      notify.success(`Deleted audio "${audio.reference_text}"`);
      await invalidateAndRefetch();
    } catch (err: unknown) {
      notify.error(
        err instanceof Error ? err.message : "Failed to delete audio."
      );
      throw err;
    } finally {
      setIsDeleting(false);
    }
  };

  return {
    audios,
    filteredAudios,
    isLoading,
    isDeleting,
    isUploading,
    isGenerating,
    searchTerm,
    setSearchTerm,
    playingAudioUrl,
    playAudio,
    stopAudio,
    handleUpload,
    handleGenerate,
    handleUpdate,
    handleDelete,
    refetch,
    error,
  };
}
