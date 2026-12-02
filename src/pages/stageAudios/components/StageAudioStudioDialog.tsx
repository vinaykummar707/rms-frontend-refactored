import { useState, useEffect, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import {
  INDIAN_LANGUAGES,
  DEFAULT_LANGUAGE,
  DEFAULT_RATE,
  resolveVoice,
} from "@/features/stops/services/edgeTtsService";
import {
  generateStageAudioFile,
  checkStageAudioDuplicate,
  slugifyText,
} from "@/features/stageAudios/services/stageAudioService";
import {
  getStagePreset,
  getDefaultReferenceText,
} from "@/features/stageAudios/services/stageAudioPresets";
import { notify } from "@/core/notifications/notificationService";
import type { ILanguageOption } from "@/features/stops/services/edgeTtsService";
import type { IStageAudio, StageType } from "@/shared/types/stageAudio";
import { STAGE_TYPES } from "@/shared/types/stageAudio";
import {
  Sparkles,
  Play,
  Pause,
  FileAudio,
  X,
  Save,
  Languages,
  Gauge,
  AlertCircle,
  Pencil,
  FileText,
  Radio,
  Lightbulb,
} from "lucide-react";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface StageAudioStudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetLanguage: ILanguageOption | null;
  targetStageType: StageType | null;
  audio?: IStageAudio | null;
  onSave: (
    payload: {
      language: string;
      stageType: StageType;
      referenceText: string;
      announcementText: string;
      file: File | null;
      metadata?: { voice?: string; speed?: string };
    },
    existingAudio?: IStageAudio
  ) => Promise<void>;
}

export function StageAudioStudioDialog({
  open,
  onOpenChange,
  targetLanguage,
  targetStageType,
  audio,
  onSave,
}: StageAudioStudioDialogProps) {
  const isEdit = Boolean(audio);

  const [languageCode, setLanguageCode] = useState<string>(DEFAULT_LANGUAGE);
  const [stageType, setStageType] = useState<StageType>("next_stop");

  const [referenceText, setReferenceText] = useState("");
  const [referenceTextError, setReferenceTextError] = useState("");

  const [announcementText, setAnnouncementText] = useState("");
  const [announcementTextError, setAnnouncementTextError] = useState("");

  const [ttsGender, setTtsGender] = useState<"female" | "male">("female");
  const [ttsRate, setTtsRate] = useState<string>(DEFAULT_RATE);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [generalError, setGeneralError] = useState("");

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Initialize or reset state on open/target changes
  useEffect(() => {
    if (open) {
      if (audio) {
        setLanguageCode(audio.language);
        setStageType(audio.stage_type);
        setReferenceText(audio.reference_text || "");
        setAnnouncementText(audio.announcement_text || "");
        setTtsRate(audio.speed || DEFAULT_RATE);
      } else {
        const lang = targetLanguage?.code || DEFAULT_LANGUAGE;
        const stage = targetStageType || "next_stop";
        const langObj =
          targetLanguage || INDIAN_LANGUAGES.find((l) => l.code === lang);

        setLanguageCode(lang);
        setStageType(stage);

        const defaultRef = getDefaultReferenceText(
          langObj?.name || "English",
          stage
        );
        const defaultPreset = getStagePreset(lang, stage);

        setReferenceText(defaultRef);
        setAnnouncementText(defaultPreset);
        setTtsGender("female");
        setTtsRate(DEFAULT_RATE);
      }

      setReferenceTextError("");
      setAnnouncementTextError("");
      setSelectedFile(null);
      setPreviewUrl(null);
      setIsPlayingAudio(false);
      setIsSynthesizing(false);
      setIsCheckingDuplicate(false);
      setIsSaving(false);
      setGeneralError("");
    }
  }, [open, audio, targetLanguage, targetStageType]);

  // Object URL cleanup for preview
  useEffect(() => {
    if (selectedFile) {
      const url = URL.createObjectURL(selectedFile);
      setPreviewUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    } else {
      setPreviewUrl(null);
    }
  }, [selectedFile]);

  // Player cleanup
  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.removeAttribute("src");
      }
    };
  }, []);

  // Sync selectedFile name prefix when referenceText changes
  useEffect(() => {
    if (selectedFile && referenceText.trim()) {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "mp3";
      const slug = slugifyText(referenceText.trim()) || stageType;
      if (!selectedFile.name.startsWith(`${slug}-`)) {
        const timestampMatch = selectedFile.name.match(/-(\d+)\.[^.]+$/);
        const ts = timestampMatch ? timestampMatch[1] : Date.now();
        const renamed = new File([selectedFile], `${slug}-${ts}.${ext}`, {
          type: selectedFile.type,
        });
        setSelectedFile(renamed);
      }
    }
  }, [referenceText, stageType]);

  // Current language metadata
  const currentLanguage = useMemo(
    () =>
      INDIAN_LANGUAGES.find((l) => l.code === languageCode) ||
      INDIAN_LANGUAGES[0],
    [languageCode]
  );

  const currentStageMeta = useMemo(
    () => STAGE_TYPES.find((s) => s.type === stageType) || STAGE_TYPES[0],
    [stageType]
  );

  const nativePreset = useMemo(
    () => getStagePreset(languageCode, stageType),
    [languageCode, stageType]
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

  const displayExistingFileName = useMemo(() => {
    if (!audio) return "";
    const ext = audio.file_name?.split(".").pop() || "mp3";
    if (referenceText.trim()) {
      const slug = slugifyText(referenceText.trim());
      return `${slug}.${ext}`;
    }
    return audio.file_name;
  }, [audio, referenceText]);

  const togglePlayAudio = (url: string) => {
    if (!audioPlayerRef.current) {
      audioPlayerRef.current = new Audio();
      audioPlayerRef.current.onended = () => setIsPlayingAudio(false);
      audioPlayerRef.current.onerror = () => setIsPlayingAudio(false);
    }

    if (isPlayingAudio) {
      audioPlayerRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      audioPlayerRef.current.src = url;
      audioPlayerRef.current
        .play()
        .then(() => setIsPlayingAudio(true))
        .catch((err) => {
          console.warn("[StageAudioStudioDialog] Playback error:", err);
          setIsPlayingAudio(false);
        });
    }
  };

  // Synthesize via Edge-TTS
  const handleGenerate = async () => {
    const trimmedRefText = referenceText.trim();
    const trimmedAnnounceText = announcementText.trim();

    let hasError = false;
    if (!trimmedRefText) {
      setReferenceTextError("Reference title is required.");
      hasError = true;
    } else {
      setReferenceTextError("");
    }

    if (!trimmedAnnounceText) {
      setAnnouncementTextError("Announcement speech text is required.");
      hasError = true;
    } else {
      setAnnouncementTextError("");
    }

    if (hasError) return;
    setGeneralError("");

    try {
      setIsSynthesizing(true);
      const file = await generateStageAudioFile(
        trimmedAnnounceText,
        trimmedRefText,
        stageType,
        {
          language: languageCode,
          gender: ttsGender,
          rate: ttsRate,
        }
      );

      setSelectedFile(file);
      notify.success("Synthesized stage audio announcement via Edge-TTS!");

      // Auto play preview
      const tempUrl = URL.createObjectURL(file);
      togglePlayAudio(tempUrl);
    } catch (err: any) {
      console.error("[StageAudioStudioDialog] TTS error:", err);
      setGeneralError(err.message || "Failed to generate audio via Edge-TTS.");
      notify.error(err.message || "TTS synthesis failed.");
    } finally {
      setIsSynthesizing(false);
    }
  };

  // Direct file upload (.mp3, .wav)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase();
    const isMp3 = ext === "mp3" || file.type.includes("mpeg") || file.type.includes("mp3");
    const isWav = ext === "wav" || file.type.includes("wav") || file.type.includes("wave");

    if (!isMp3 && !isWav) {
      setGeneralError("Only .mp3 and .wav audio files are allowed.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setGeneralError("Audio file size must be less than 20MB.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const refSlug = referenceText.trim() ? slugifyText(referenceText.trim()) : stageType;
    const namedFile = new File([file], `${refSlug}-${Date.now()}.${ext}`, {
      type: file.type,
    });

    setGeneralError("");
    setSelectedFile(namedFile);
  };

  // Save / Update validation
  const handleSave = async () => {
    const trimmedRefText = referenceText.trim();
    const trimmedAnnounceText = announcementText.trim();

    let hasError = false;
    if (!trimmedRefText) {
      setReferenceTextError("Reference title is required.");
      hasError = true;
    } else {
      setReferenceTextError("");
    }

    if (!trimmedAnnounceText) {
      setAnnouncementTextError("Announcement speech text is required.");
      hasError = true;
    } else {
      setAnnouncementTextError("");
    }

    if (!isEdit && !selectedFile) {
      setGeneralError("Please synthesize or upload an audio file first.");
      hasError = true;
    }

    if (hasError) return;

    try {
      setIsCheckingDuplicate(true);
      setGeneralError("");

      // Duplicate validation
      const isDuplicate = await checkStageAudioDuplicate(
        languageCode,
        stageType,
        audio?.id
      );

      if (isDuplicate) {
        setGeneralError(
          `An audio announcement for stage "${stageType}" in "${languageCode}" already exists. Please edit the existing record instead.`
        );
        setIsCheckingDuplicate(false);
        return;
      }

      setIsSaving(true);
      const voiceName = resolveVoice(languageCode, ttsGender);

      await onSave(
        {
          language: languageCode,
          stageType,
          referenceText: trimmedRefText,
          announcementText: trimmedAnnounceText,
          file: selectedFile,
          metadata: {
            voice: voiceName,
            speed: ttsRate,
          },
        },
        audio || undefined
      );

      onOpenChange(false);
    } catch (err: any) {
      console.error("[StageAudioStudioDialog] Save error:", err);
      setGeneralError(err.message || "Failed to save stage audio.");
    } finally {
      setIsCheckingDuplicate(false);
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && (isSaving || isSynthesizing || isCheckingDuplicate)) return;
        onOpenChange(next);
      }}
      disablePointerDismissal={true}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <input
          type="file"
          ref={fileInputRef}
          accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav"
          className="hidden"
          onChange={handleFileChange}
        />

        <DialogHeader className="border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {isEdit ? <Pencil className="size-4" /> : <Radio className="size-4" />}
            </div>
            <div>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                <span>{isEdit ? "Edit Stage Audio" : "Configure Stage Audio"}</span>
                <Badge variant="outline" className={currentStageMeta.color}>
                  {currentStageMeta.label}
                </Badge>
              </DialogTitle>
              <DialogDescription>
                Waypoint stage announcement leading clip for {currentLanguage.name} ({currentLanguage.nativeName})
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs">
            <div className="flex items-center gap-2">
              <Languages className="size-4 shrink-0 text-primary" />
              <span className="font-semibold text-foreground">Target Language:</span>
              <span className="font-bold text-foreground">{currentLanguage.name}</span>
              <span className="font-medium text-muted-foreground">
                ({currentLanguage.nativeName})
              </span>
            </div>
            <Badge variant="secondary" className="font-mono uppercase">
              {languageCode}
            </Badge>
          </div>

          <Field data-invalid={Boolean(referenceTextError) || undefined}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="stage-ref-text" className="flex items-center gap-1.5">
                <FileText className="size-3.5 text-primary" />
                <span>Reference Title / Name *</span>
              </FieldLabel>
              <span className="text-xs text-muted-foreground">
                Used for table inventory record and file name prefix
              </span>
            </div>
            <Input
              id="stage-ref-text"
              value={referenceText}
              onChange={(e) => {
                setReferenceText(e.target.value);
                if (referenceTextError) setReferenceTextError("");
              }}
              placeholder="e.g. Kannada - Next Stop Is"
              aria-invalid={Boolean(referenceTextError)}
              autoFocus
            />
            {referenceTextError && <FieldError>{referenceTextError}</FieldError>}
          </Field>

          <Field data-invalid={Boolean(announcementTextError) || undefined}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldLabel
                htmlFor="stage-announce-text"
                className="flex items-center gap-1.5"
              >
                <Radio className="size-3.5 text-warning" />
                <span>Announcement Speech Text (Spoken by Edge-TTS) *</span>
              </FieldLabel>

              {nativePreset && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setAnnouncementText(nativePreset);
                    if (announcementTextError) setAnnouncementTextError("");
                  }}
                  className="bg-primary/10 text-primary hover:bg-primary/15"
                  title={`Insert preset: "${nativePreset}"`}
                >
                  <Lightbulb data-icon="inline-start" className="text-warning" />
                  <span>
                    Use Native Preset: <strong>"{nativePreset}"</strong>
                  </span>
                </Button>
              )}
            </div>
            <Textarea
              id="stage-announce-text"
              rows={2}
              value={announcementText}
              onChange={(e) => {
                setAnnouncementText(e.target.value);
                if (announcementTextError) setAnnouncementTextError("");
              }}
              placeholder={`e.g. ${nativePreset || "Next stop is"}`}
              className="resize-none"
              aria-invalid={Boolean(announcementTextError)}
            />
            {announcementTextError && <FieldError>{announcementTextError}</FieldError>}
          </Field>

          {/* Edge-TTS Studio Configuration Box */}
          <div className="space-y-3 rounded-xl border border-warning/30 bg-warning/5 p-3.5">
            <div className="flex items-center gap-2 border-b border-warning/20 pb-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-warning/15 text-warning">
                <Sparkles className="size-4" />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-foreground">
                  Edge-TTS Speech Synthesis Engine
                </h4>
                <p className="text-xs text-muted-foreground">
                  Synthesize natural audio using neural voice or upload pre-recorded audio.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-end">
              <Field className="flex-1">
                <FieldLabel className="text-xs">Voice Gender</FieldLabel>
                <ToggleGroup
                  variant="outline"
                  value={[ttsGender]}
                  onValueChange={(vals) => {
                    const next = vals[0];
                    if (next === "female" || next === "male") setTtsGender(next);
                  }}
                  aria-label="Voice gender"
                >
                  <ToggleGroupItem value="female" className="flex-1">
                    Female
                  </ToggleGroupItem>
                  <ToggleGroupItem value="male" className="flex-1">
                    Male
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>

              <Field className="w-full shrink-0 sm:w-[140px]">
                <FieldLabel htmlFor="stage-tts-speed" className="flex items-center gap-1 text-xs">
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
                  <SelectTrigger id="stage-tts-speed" className="w-full">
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

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  onClick={handleGenerate}
                  disabled={isSynthesizing}
                >
                  {isSynthesizing ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      <span>Synthesizing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles data-icon="inline-start" />
                      <span>Generate</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload studio .mp3 or .wav"
                >
                  <FileAudio data-icon="inline-start" />
                  <span>Upload</span>
                </Button>
              </div>
            </div>
          </div>

          {selectedFile && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/5 p-3">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-success/15 text-success">
                  <FileAudio className="size-4" />
                </div>
                <div className="truncate">
                  <span className="block truncate font-mono text-xs font-medium text-foreground">
                    {selectedFile.name}
                  </span>
                  <span className="text-xs text-success tabular-nums">
                    {formatFileSize(selectedFile.size)} • Ready to save
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {previewUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant={isPlayingAudio ? "default" : "outline"}
                    onClick={() => togglePlayAudio(previewUrl)}
                  >
                    {isPlayingAudio ? (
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
                  aria-label="Remove selection"
                  title="Remove selection"
                  onClick={() => {
                    if (audioPlayerRef.current) audioPlayerRef.current.pause();
                    setIsPlayingAudio(false);
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                >
                  <X className="size-4" />
                </Button>
              </div>
            </div>
          )}

          {isEdit && audio && !selectedFile && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-info/15 text-info">
                  <FileAudio className="size-4" />
                </div>
                <div className="truncate">
                  <span className="block truncate font-mono text-xs font-medium text-foreground">
                    {displayExistingFileName}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatFileSize(audio.file_size)} • Current saved stage audio
                  </span>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                variant={isPlayingAudio ? "default" : "outline"}
                onClick={() => togglePlayAudio(audio.url)}
              >
                {isPlayingAudio ? (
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
            </div>
          )}

          {generalError && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{generalError}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving || isCheckingDuplicate || isSynthesizing}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isCheckingDuplicate || isSynthesizing}
          >
            {isSaving ? (
              <>
                <Spinner data-icon="inline-start" />
                <span>Saving...</span>
              </>
            ) : isCheckingDuplicate ? (
              <>
                <Spinner data-icon="inline-start" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <Save data-icon="inline-start" />
                <span>{isEdit ? "Update Stage Audio" : "Save to Stage Matrix"}</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default StageAudioStudioDialog;
