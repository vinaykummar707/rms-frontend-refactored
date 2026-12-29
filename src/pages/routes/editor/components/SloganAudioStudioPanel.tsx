import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { ActionTooltip } from "@/components/common/ActionTooltip";
import {
  DEFAULT_RATE,
  INDIAN_LANGUAGES,
  synthesizeNamedTtsFile,
} from "@/features/stops/services/edgeTtsService";
import {
  deleteAudioFromAudiosBucket,
  uploadSloganAudioFile,
} from "@/integrations/supabase/storage";
import {
  EDGE_TTS_LANGUAGE_OPTIONS,
  EDGE_TTS_SPEED_OPTIONS,
  resolveOnDemandAudioStoragePath,
  resolveTtsLocaleFromRouteLang,
} from "@/shared/utils/ttsOptions";
import { notify } from "@/core/notifications/notificationService";
import {
  AlertCircle,
  FileAudio,
  Gauge,
  Languages,
  Play,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";

export interface SloganAudioStudioPanelProps {
  slideText: string;
  slideLanguage: string;
  audioFileUrl?: string | null;
  audioFileName?: string | null;
  audioStoragePath?: string | null;
  audioSource?: "premade" | "on_demand" | null;
  isPlayingAudio: boolean;
  onTogglePlay: (url?: string | null) => void;
  onStopPlay: () => void;
  onAudioAttached: (payload: {
    fileUrl: string;
    fileName: string;
    storagePath: string;
    source: "on_demand";
  }) => void;
  onAudioDeleted: () => void;
  onOpenPremadePicker?: () => void;
  canPickPremade?: boolean;
  canUseTTS?: boolean;
  /** Name of the message in the user texts. */
  messageLabel?: string;
}

export function SloganAudioStudioPanel({
  slideText,
  slideLanguage,
  audioFileUrl,
  audioFileName,
  audioStoragePath,
  audioSource,
  isPlayingAudio,
  onTogglePlay,
  onStopPlay,
  onAudioAttached,
  onAudioDeleted,
  onOpenPremadePicker,
  canPickPremade = true,
  canUseTTS = true,
  messageLabel = "slogan",
}: SloganAudioStudioPanelProps) {
  const [prevSlideLang, setPrevSlideLang] = useState(slideLanguage);
  const [ttsLanguage, setTtsLanguage] = useState<string>(() =>
    resolveTtsLocaleFromRouteLang(slideLanguage)
  );
  const [ttsGender, setTtsGender] = useState<"female" | "male">("female");
  const [ttsRate, setTtsRate] = useState<string>(DEFAULT_RATE);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  if (slideLanguage !== prevSlideLang) {
    setPrevSlideLang(slideLanguage);
    setTtsLanguage(resolveTtsLocaleFromRouteLang(slideLanguage));
  }

  const trimmedSlideText = slideText.trim();
  const onDemandStoragePath = resolveOnDemandAudioStoragePath(
    audioStoragePath,
    audioFileUrl,
    audioSource
  );
  const isOnDemandOwned = Boolean(onDemandStoragePath);

  const handleGenerate = async () => {
    if (!trimmedSlideText) {
      setErrorMsg(`Enter ${messageLabel} text above before generating announcement audio.`);
      return;
    }

    setErrorMsg("");
    try {
      setIsSynthesizing(true);
      if (isPlayingAudio) {
        onStopPlay();
      }

      const audioFile = await synthesizeNamedTtsFile(
        trimmedSlideText,
        trimmedSlideText,
        {
          language: ttsLanguage,
          gender: ttsGender,
          rate: ttsRate,
        }
      );

      const uploaded = await uploadSloganAudioFile(audioFile);

      // Clean up superseded on-demand slogan audio file if regenerating
      if (onDemandStoragePath && onDemandStoragePath !== uploaded.storagePath) {
        try {
          await deleteAudioFromAudiosBucket(onDemandStoragePath);
        } catch (cleanupErr) {
          console.warn("[SloganAudioStudioPanel] Failed to remove prior slogan audio:", cleanupErr);
        }
      }

      onAudioAttached({
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        storagePath: uploaded.storagePath,
        source: "on_demand",
      });

      notify.success(`Generated and saved ${messageLabel} announcement audio!`);
      onTogglePlay(uploaded.fileUrl);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to generate and store slogan audio.";
      setErrorMsg(msg);
      notify.error(msg);
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleDeleteAudio = async () => {
    if (isDeleting || isSynthesizing) return;

    setErrorMsg("");
    try {
      setIsDeleting(true);
      if (isPlayingAudio) {
        onStopPlay();
      }

      if (onDemandStoragePath) {
        await deleteAudioFromAudiosBucket(onDemandStoragePath);
        notify.success("Deleted generated audio from Supabase Storage.");
      }

      onAudioDeleted();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to delete audio from Supabase Storage.";
      setErrorMsg(msg);
      notify.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
      <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-card px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground">
            <Volume2 className="size-3.5" />
          </span>
          <div className="min-w-0">
            <span className="block truncate text-xs font-semibold text-foreground">
              Slide Announcement Audio
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {audioFileUrl ? "Audio clip attached" : "Attach premade or synthesize via TTS"}
            </span>
          </div>
        </div>
        {canPickPremade && onOpenPremadePicker && (
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={onOpenPremadePicker}
            disabled={isSynthesizing || isDeleting}
          >
            <FileAudio data-icon="inline-start" />
            Pick Premade
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 p-3.5">
        {/* Attached Audio Playback & Delete Strip */}
        {audioFileUrl && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-success/35 bg-success-subtle text-success-subtle-foreground">
                <FileAudio className="size-3.5" />
              </span>
              <span
                className="truncate font-mono text-xs font-semibold text-foreground"
                title={audioFileName || "slogan-audio.mp3"}
              >
                {audioFileName || "slogan-audio.mp3"}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                size="xs"
                variant={isPlayingAudio ? "primary" : "secondary"}
                onClick={() => onTogglePlay(audioFileUrl)}
                disabled={isDeleting}
              >
                {isPlayingAudio ? (
                  <>
                    <Square className="fill-current" data-icon="inline-start" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="fill-current" data-icon="inline-start" />
                    <span>Play</span>
                  </>
                )}
              </Button>

              <ActionTooltip
                label={
                  isOnDemandOwned
                    ? "Delete generated audio from Supabase Storage"
                    : "Remove attached audio from slide"
                }
              >
                <Button
                  type="button"
                  size="icon-xs"
                  variant="destructive"
                  onClick={handleDeleteAudio}
                  disabled={isDeleting || isSynthesizing}
                  aria-label={
                    isOnDemandOwned
                      ? "Delete generated audio from Supabase Storage"
                      : "Remove attached audio from slide"
                  }
                >
                  {isDeleting ? <Spinner /> : <Trash2 className="size-3.5" />}
                </Button>
              </ActionTooltip>
            </div>
          </div>
        )}

        {/* Compact On-Demand Edge-TTS Generator Card (gated by tts_studio toggle) */}
        {canUseTTS && (
          <div className="flex flex-col gap-3 rounded-xl border border-brand-border/65 bg-surface-tinted/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                  <Sparkles className="size-3.5" />
                </span>
                <span className="text-xs font-semibold text-foreground">
                  On-Demand Edge-TTS
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">Uses typed text</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Voice Language */}
              <Field>
                <FieldLabel className="text-xs text-muted-foreground flex items-center gap-1">
                  <Languages className="size-3" />
                  Voice Language
                </FieldLabel>
                <Select
                  value={ttsLanguage}
                  onValueChange={(val) => {
                    if (val) setTtsLanguage(val);
                  }}
                  items={EDGE_TTS_LANGUAGE_OPTIONS}
                >
                  <SelectTrigger className="w-full bg-card" aria-label="Voice Language">
                    <SelectValue placeholder="Language" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    <SelectGroup>
                      {INDIAN_LANGUAGES.map((lang) => (
                        <SelectItem key={lang.code} value={lang.code}>
                          {lang.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              {/* Speed */}
              <Field>
                <FieldLabel className="text-xs text-muted-foreground flex items-center gap-1">
                  <Gauge className="size-3" />
                  Speed
                </FieldLabel>
                <Select
                  value={ttsRate}
                  onValueChange={(val) => {
                    if (val) setTtsRate(val);
                  }}
                  items={EDGE_TTS_SPEED_OPTIONS as unknown as { value: string; label: string }[]}
                >
                  <SelectTrigger className="w-full bg-card" aria-label="Speech Speed">
                    <SelectValue placeholder="Speed" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {EDGE_TTS_SPEED_OPTIONS.map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              {/* Gender Toggle */}
              <ToggleGroup
                variant="outline"
                size="sm"
                value={[ttsGender]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (next === "female" || next === "male") {
                    setTtsGender(next);
                  }
                }}
                aria-label="Voice gender"
              >
                <ToggleGroupItem value="female">Female</ToggleGroupItem>
                <ToggleGroupItem value="male">Male</ToggleGroupItem>
              </ToggleGroup>

              <Button
                type="button"
                size="sm"
                onClick={handleGenerate}
                disabled={isSynthesizing || isDeleting || !trimmedSlideText}
                className="flex-1"
              >
                {isSynthesizing ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <Sparkles data-icon="inline-start" />
                    <span>{audioFileUrl ? "Regenerate Audio" : "Generate Audio"}</span>
                  </>
                )}
              </Button>
            </div>

            {errorMsg && (
              <FieldError className="flex items-center gap-1.5 text-xs">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </FieldError>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
