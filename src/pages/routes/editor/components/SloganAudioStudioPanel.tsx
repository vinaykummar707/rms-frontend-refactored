import { useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Loader2,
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
  onOpenPremadePicker: () => void;
  canUseTTS?: boolean;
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
  canUseTTS = true,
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
      setErrorMsg("Enter slogan text above before generating announcement audio.");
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

      notify.success("Generated and saved slogan announcement audio!");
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
    <div className="space-y-2.5 pt-2 border-t border-border/60">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <Volume2 className="h-3.5 w-3.5 text-primary" />
          <span>Slide Announcement Audio</span>
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-6 text-[11px] px-2 text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
          onClick={onOpenPremadePicker}
          disabled={isSynthesizing || isDeleting}
        >
          <FileAudio className="h-3 w-3" />
          <span>Pick Premade</span>
        </Button>
      </div>

      {/* Attached Audio Playback & Delete Strip */}
      {audioFileUrl && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2">
          <span
            className="text-[11px] font-mono text-amber-700 dark:text-amber-300 truncate min-w-0"
            title={audioFileName || "slogan-audio.mp3"}
          >
            {audioFileName || "slogan-audio.mp3"}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              size="sm"
              variant={isPlayingAudio ? "default" : "outline"}
              className="h-7 text-xs px-2.5 gap-1 cursor-pointer"
              onClick={() => onTogglePlay(audioFileUrl)}
              disabled={isDeleting}
            >
              {isPlayingAudio ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" />
                  <span>Play</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
              onClick={handleDeleteAudio}
              disabled={isDeleting || isSynthesizing}
              title={
                isOnDemandOwned
                  ? "Delete generated audio from Supabase Storage"
                  : "Remove attached audio from slide"
              }
            >
              {isDeleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Compact On-Demand Edge-TTS Generator Card (gated by tts_studio toggle) */}
      {canUseTTS && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span className="text-[11px] font-bold text-foreground">
              On-Demand Audio Generation
            </span>
          </div>
          <span className="text-[10px] text-muted-foreground">Uses typed text</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* Voice Language */}
          <div className="space-y-1">
            <label className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
              <Languages className="h-3 w-3" />
              <span>Voice Language</span>
            </label>
            <Select
              value={ttsLanguage}
              onValueChange={(val) => {
                if (val) setTtsLanguage(val);
              }}
              items={EDGE_TTS_LANGUAGE_OPTIONS}
            >
              <SelectTrigger className="h-7 text-xs w-full bg-background">
                <SelectValue placeholder="Language" />
              </SelectTrigger>
              <SelectContent className="max-h-56">
                {INDIAN_LANGUAGES.map((lang) => (
                  <SelectItem key={lang.code} value={lang.code} className="text-xs">
                    <span>{lang.name}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Speed */}
          <div className="space-y-1">
            <label className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
              <Gauge className="h-3 w-3" />
              <span>Speed</span>
            </label>
            <Select
              value={ttsRate}
              onValueChange={(val) => {
                if (val) setTtsRate(val);
              }}
              items={EDGE_TTS_SPEED_OPTIONS as unknown as { value: string; label: string }[]}
            >
              <SelectTrigger className="h-7 text-xs w-full bg-background">
                <SelectValue placeholder="Speed" />
              </SelectTrigger>
              <SelectContent>
                {EDGE_TTS_SPEED_OPTIONS.map((s) => (
                  <SelectItem key={s.value} value={s.value} className="text-xs">
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          {/* Gender Toggle */}
          <div className="flex items-center rounded-lg border border-border bg-background p-0.5 h-7 w-32 shrink-0">
            <button
              type="button"
              onClick={() => setTtsGender("female")}
              className={cn(
                "flex-1 text-[11px] py-0.5 rounded-md font-medium transition-all cursor-pointer",
                ttsGender === "female"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Female
            </button>
            <button
              type="button"
              onClick={() => setTtsGender("male")}
              className={cn(
                "flex-1 text-[11px] py-0.5 rounded-md font-medium transition-all cursor-pointer",
                ttsGender === "male"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Male
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleGenerate}
            disabled={isSynthesizing || isDeleting || !trimmedSlideText}
            className="h-7 text-xs gap-1.5 font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow-xs px-3 cursor-pointer flex-1"
          >
            {isSynthesizing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>{audioFileUrl ? "Regenerate Audio" : "Generate Audio"}</span>
              </>
            )}
          </Button>
        </div>

        {errorMsg && (
          <p className="text-[11px] font-medium text-destructive flex items-center gap-1 pt-0.5">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>{errorMsg}</span>
          </p>
        )}
        </div>
      )}
    </div>
  );
}
