import { supabase } from "@/integrations/supabase/client";
import { uploadStopAudioFile } from "@/integrations/supabase/storage";
import { slugifyAudioText } from "@/shared/utils/ttsOptions";
import { env } from "@/config/env";
import {
  INDIAN_LANGUAGES,
  DEFAULT_LANGUAGE,
  DEFAULT_VOICE,
  DEFAULT_RATE,
  resolveVoice,
  type ILanguageOption,
} from "../../../../server/voices";

export { INDIAN_LANGUAGES, DEFAULT_LANGUAGE, DEFAULT_VOICE, DEFAULT_RATE, resolveVoice };
export type { ILanguageOption };

export function getTtsSynthesizeUrl(baseUrl: string = env.VITE_TTS_API_URL): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "/api/tts/synthesize";
  if (trimmed.endsWith("/api/tts/synthesize")) return trimmed;
  if (trimmed.endsWith("/api/tts")) return `${trimmed}/synthesize`;
  return `${trimmed}/api/tts/synthesize`;
}

export interface SynthesizeOptions {
  voice?: string;
  language?: string;
  gender?: "female" | "male";
  rate?: string;
  volume?: string;
  pitch?: string;
}

/**
 * Creates a fallback synthetic WAV chime for development or offline testing
 */
export function createSyntheticWavBlob(
  durationSeconds: number = 0.8,
  frequency: number = 440
): Blob {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + numSamples * 2, true);
  view.setUint32(8, 0x57415645, false); // "WAVE"
  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = Math.sin(2 * Math.PI * frequency * t) * Math.exp(-3 * t);
    const intSample = Math.max(-1, Math.min(1, sample)) * 0x7fff;
    view.setInt16(44 + i * 2, intSample, true);
  }

  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Synthesizes audio using Microsoft Edge TTS via the local Express relay server
 */
export async function synthesizeEdgeTts(
  text: string,
  options: SynthesizeOptions = {}
): Promise<{ blob: Blob; audioUrl: string }> {
  if (!text || !text.trim()) {
    throw new Error("Text is required for audio synthesis.");
  }

  try {
    const response = await fetch(getTtsSynthesizeUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text,
        voice: options.voice,
        language: options.language || DEFAULT_LANGUAGE,
        gender: options.gender || "female",
        rate: options.rate || DEFAULT_RATE,
        volume: options.volume || "+0%",
        pitch: options.pitch || "+0Hz",
      }),
    });

    if (!response.ok) {
      const errorJson = await response.json().catch(() => null);
      const message =
        errorJson?.error ||
        errorJson?.details ||
        `TTS server returned error status ${response.status}`;
      throw new Error(message);
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      throw new Error(
        "TTS endpoint returned HTML instead of audio. Configure an /api/tts reverse proxy or set VITE_TTS_API_URL."
      );
    }

    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error("Received empty audio response from TTS server.");
    }

    const audioUrl = URL.createObjectURL(blob);
    return { blob, audioUrl };
  } catch (err: any) {
    console.error("[edgeTtsService] Synthesis error:", err);
    throw err;
  }
}

/**
 * Synthesizes speech using Microsoft Edge-TTS and wraps the result in a named File.
 * Reusable across Premade Audios, Stops, and Route Slogan on-demand generation.
 */
export async function synthesizeNamedTtsFile(
  spokenText: string,
  fileNamePrefix: string,
  options: SynthesizeOptions = {}
): Promise<File> {
  const { blob } = await synthesizeEdgeTts(spokenText, options);
  const slug = slugifyAudioText(fileNamePrefix) || "tts-audio";
  const fileName = `${slug}-${Date.now()}.mp3`;

  return new File([blob], fileName, { type: "audio/mpeg" });
}

/**
 * Synthesizes speech and returns a File object suitable for uploading to Supabase
 */
export async function generateStopAudioFile(
  stopName: string,
  options: SynthesizeOptions = {}
): Promise<File> {
  return synthesizeNamedTtsFile(stopName, `tts-${stopName || "stop"}`, options);
}

/**
 * Synthesizes audio for a stop, uploads to Supabase storage 'stops' bucket,
 * and inserts a record into the 'stop_audios' database table.
 */
export async function generateAndUploadStopAudio(
  stopName: string,
  stopId: string,
  options: SynthesizeOptions = {}
): Promise<{ fileUrl: string; size: number; fileName: string }> {
  if (!stopName || !stopId) {
    throw new Error("Both stopName and stopId are required.");
  }

  const audioFile = await generateStopAudioFile(stopName, options);
  const { fileUrl, size } = await uploadStopAudioFile(audioFile, stopId);

  // Insert database record
  const { error: dbError } = await supabase.from("stop_audios").insert([
    {
      stop_id: stopId,
      url: fileUrl,
      file_name: audioFile.name,
      file_size: size,
    },
  ]);

  if (dbError) {
    throw new Error(`Failed to save stop audio record: ${dbError.message}`);
  }

  return {
    fileUrl,
    size,
    fileName: audioFile.name,
  };
}

