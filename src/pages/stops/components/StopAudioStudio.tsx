import React, { useState, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { notify } from "@/core/notifications/notificationService";
import {
  INDIAN_LANGUAGES,
  DEFAULT_LANGUAGE,
  DEFAULT_RATE,
  generateStopAudioFile,
} from "@/features/stops/services/edgeTtsService";
import type { IStopAudio } from "@/shared/types/stop";
import {
  Upload,
  Play,
  Pause,
  Trash2,
  Sparkles,
  FileAudio,
  X,
  Languages,
  Gauge,
  Volume2,
} from "lucide-react";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function FieldErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return <FieldError>{message}</FieldError>;
}

export interface StopAudioStudioProps {
  stopName: string;
  existingAudio?: IStopAudio | null;
  selectedAudioFile: File | null;
  onSelectAudioFile: (file: File | null) => void;
  markedDeleteExistingAudio: boolean;
  onSetMarkedDeleteExistingAudio: (val: boolean) => void;
  audioFileError?: string;
  onSetAudioFileError?: (err: string) => void;
}

export function StopAudioStudio({
  stopName,
  existingAudio,
  selectedAudioFile,
  onSelectAudioFile,
  markedDeleteExistingAudio,
  onSetMarkedDeleteExistingAudio,
  audioFileError = "",
  onSetAudioFileError,
}: StopAudioStudioProps) {
  // Edge-TTS Generation States
  const [speechText, setSpeechText] = useState(stopName || "");
  const [ttsLanguage, setTtsLanguage] = useState<string>(DEFAULT_LANGUAGE);
  const [ttsGender, setTtsGender] = useState<"female" | "male">("female");
  const [ttsRate, setTtsRate] = useState<string>(DEFAULT_RATE);
  const [isSynthesizing, setIsSynthesizing] = useState(false);

  // Audio Playback
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Selected file object URL for preview
  const [selectedFileUrl, setSelectedFileUrl] = useState<string | null>(null);

  // Synchronize speechText when stopName prop changes (e.g. user edits name in Step 1)
  useEffect(() => {
    if (stopName) {
      setSpeechText(stopName);
    }
  }, [stopName]);

  // Create preview URL when a new file is chosen / generated
  useEffect(() => {
    if (selectedAudioFile) {
      const url = URL.createObjectURL(selectedAudioFile);
      setSelectedFileUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    } else {
      setSelectedFileUrl(null);
    }
  }, [selectedAudioFile]);

  // Stop playback when component unmounts
  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.removeAttribute("src");
      }
    };
  }, []);

  const languageItems = useMemo(
    () =>
      INDIAN_LANGUAGES.map((l) => ({
        value: l.code,
        label: `${l.name} (${l.nativeName})`,
      })),
    []
  );

  const speedItems = useMemo(
    () => [
      { value: "-8%", label: "0.90x (Clear)" },
      { value: "-4%", label: "0.95x (Transit)" },
      { value: "+0%", label: "1.00x (Normal)" },
      { value: "+5%", label: "1.05x (Fast)" },
    ],
    []
  );

  // Play / Pause toggle
  const togglePlayAudio = (url: string) => {
    if (!audioPlayerRef.current) {
      audioPlayerRef.current = new Audio();
      audioPlayerRef.current.onended = () => setPlayingAudioUrl(null);
      audioPlayerRef.current.onerror = () => setPlayingAudioUrl(null);
    }

    if (playingAudioUrl === url) {
      audioPlayerRef.current.pause();
      setPlayingAudioUrl(null);
      return;
    }

    audioPlayerRef.current.src = url;
    audioPlayerRef.current
      .play()
      .then(() => setPlayingAudioUrl(url))
      .catch((err) => {
        console.warn("Audio playback failed:", err);
        setPlayingAudioUrl(null);
      });
  };

  // Audio File Picker handler (Strictly restricted to MP3 and WAV)
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase();
    const isMp3 = ext === "mp3" || file.type.includes("mpeg") || file.type.includes("mp3");
    const isWav = ext === "wav" || file.type.includes("wav") || file.type.includes("wave");

    if (!isMp3 && !isWav) {
      onSetAudioFileError?.("Only .mp3 and .wav audio files are allowed.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      onSetAudioFileError?.("Audio file size must be less than 20MB.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    onSetAudioFileError?.("");
    onSelectAudioFile(file);
    onSetMarkedDeleteExistingAudio(false);
  };

  // Trigger Edge-TTS Synthesis
  const handleGenerateAudioTts = async () => {
    const textToSpeak = speechText.trim() || stopName.trim();
    if (!textToSpeak) {
      onSetAudioFileError?.("Please provide a stop name to generate audio.");
      return;
    }

    try {
      setIsSynthesizing(true);
      onSetAudioFileError?.("");
      const file = await generateStopAudioFile(textToSpeak, {
        language: ttsLanguage,
        gender: ttsGender,
        rate: ttsRate,
      });

      onSelectAudioFile(file);
      onSetMarkedDeleteExistingAudio(false);
      notify.success(`Generated announcement audio for "${textToSpeak}" using Edge-TTS!`);

      // Auto-preview playback
      const tempUrl = URL.createObjectURL(file);
      togglePlayAudio(tempUrl);
    } catch (err: any) {
      console.error("[StopAudioStudio] TTS generation error:", err);
      onSetAudioFileError?.(err.message || "Failed to generate audio via Edge-TTS server.");
      notify.error(err.message || "TTS generation failed. Please verify the local server is running.");
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Hidden file input strictly restricted to .mp3 and .wav */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav"
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Case A: Already has existing audio and not marked deleted */}
      {existingAudio && !markedDeleteExistingAudio && !selectedAudioFile && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-info/15 text-info">
              <FileAudio className="size-4" />
            </div>
            <div className="truncate">
              <span className="block truncate text-xs font-medium text-foreground">
                {existingAudio.file_name || "stop-audio.mp3"}
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatFileSize(existingAudio.file_size)} • Current announcement audio
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={playingAudioUrl === existingAudio.url ? "default" : "outline"}
              onClick={() => togglePlayAudio(existingAudio.url)}
            >
              {playingAudioUrl === existingAudio.url ? (
                <>
                  <Pause data-icon="inline-start" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play data-icon="inline-start" />
                  <span>Play</span>
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              title="Replace Audio"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload data-icon="inline-start" />
              <span className="hidden sm:inline">Replace</span>
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label="Remove audio"
              title="Remove Audio"
              onClick={() => {
                if (audioPlayerRef.current) audioPlayerRef.current.pause();
                setPlayingAudioUrl(null);
                onSetMarkedDeleteExistingAudio(true);
              }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Case B: New audio file selected or synthesized */}
      {selectedAudioFile && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/5 p-3">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-success/15 text-success">
              <FileAudio className="size-4" />
            </div>
            <div className="truncate">
              <span className="block truncate text-xs font-medium text-foreground">
                {selectedAudioFile.name}
              </span>
              <span className="text-xs text-success tabular-nums">
                {formatFileSize(selectedAudioFile.size)} • Ready to save
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {selectedFileUrl && (
              <Button
                type="button"
                size="sm"
                variant={playingAudioUrl === selectedFileUrl ? "default" : "outline"}
                onClick={() => togglePlayAudio(selectedFileUrl)}
              >
                {playingAudioUrl === selectedFileUrl ? (
                  <>
                    <Pause data-icon="inline-start" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play data-icon="inline-start" />
                    <span>Preview</span>
                  </>
                )}
              </Button>
            )}

            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              aria-label="Cancel file selection"
              title="Cancel file selection"
              onClick={() => {
                if (audioPlayerRef.current) audioPlayerRef.current.pause();
                setPlayingAudioUrl(null);
                onSelectAudioFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Case C: Marked existing audio deleted */}
      {markedDeleteExistingAudio && !selectedAudioFile && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
          <span className="text-destructive">
            Existing audio file will be deleted upon saving.
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onSetMarkedDeleteExistingAudio(false)}
          >
            Undo
          </Button>
        </div>
      )}

      {/* Edge-TTS Studio Configuration Box */}
      <div className="space-y-3 rounded-xl border border-warning/30 bg-warning/5 p-3.5">
        <div className="flex items-center justify-between gap-2 border-b border-warning/20 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-warning/15 text-warning">
              <Sparkles className="size-4" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-foreground">
                On-Demand AI Audio Generation (Microsoft Edge-TTS)
              </h4>
              <p className="text-xs text-muted-foreground">
                Configure voice and pronunciation to synthesize public address announcement audio.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-end">
          <Field className="min-w-[170px] flex-1">
            <FieldLabel htmlFor="stop-tts-text" className="flex items-center gap-1 text-xs">
              <Volume2 className="size-3" />
              <span>Announcement Text</span>
            </FieldLabel>
            <Input
              id="stop-tts-text"
              value={speechText}
              onChange={(e) => setSpeechText(e.target.value)}
              placeholder="e.g. Kempegowda Bus Station"
            />
          </Field>

          <Field className="w-full shrink-0 sm:w-[155px]">
            <FieldLabel htmlFor="stop-tts-lang" className="flex items-center gap-1 text-xs">
              <Languages className="size-3" />
              <span>Language</span>
            </FieldLabel>
            <Select
              value={ttsLanguage}
              onValueChange={(val) => {
                if (val) setTtsLanguage(val);
              }}
              items={languageItems}
            >
              <SelectTrigger id="stop-tts-lang" className="w-full">
                <SelectValue placeholder="Select Language" />
              </SelectTrigger>
              <SelectContent className="max-h-56">
                <SelectGroup>
                  {INDIAN_LANGUAGES.map((lang) => (
                    <SelectItem key={lang.code} value={lang.code}>
                      <div className="flex w-full items-center justify-between gap-2">
                        <span>{lang.name}</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {lang.nativeName}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field className="w-full shrink-0 sm:w-auto">
            <FieldLabel className="text-xs">Voice</FieldLabel>
            <ToggleGroup
              variant="outline"
              value={[ttsGender]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "female" || next === "male") setTtsGender(next);
              }}
              aria-label="Voice gender"
            >
              <ToggleGroupItem value="female">Female</ToggleGroupItem>
              <ToggleGroupItem value="male">Male</ToggleGroupItem>
            </ToggleGroup>
          </Field>

          <Field className="w-full shrink-0 sm:w-[130px]">
            <FieldLabel htmlFor="stop-tts-speed" className="flex items-center gap-1 text-xs">
              <Gauge className="size-3" />
              <span>Speed</span>
            </FieldLabel>
            <Select
              value={ttsRate}
              onValueChange={(val) => {
                if (val) setTtsRate(val);
              }}
              items={speedItems}
            >
              <SelectTrigger id="stop-tts-speed" className="w-full">
                <SelectValue placeholder="Select Speed" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {speedItems.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Button
            type="button"
            onClick={handleGenerateAudioTts}
            disabled={isSynthesizing || !speechText.trim()}
            className="w-full shrink-0 sm:w-auto"
          >
            {isSynthesizing ? (
              <>
                <Spinner data-icon="inline-start" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles data-icon="inline-start" />
                <span>Generate</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Upload Custom Audio Bar */}
      <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload data-icon="inline-start" />
            <span>Upload Custom Audio (.mp3, .wav)</span>
          </Button>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            Max 20MB. Audio announcement is optional.
          </span>
        </div>
      </div>

      <FieldErrorText message={audioFileError} />
    </div>
  );
}

export default StopAudioStudio;

