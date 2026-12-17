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
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import {
  INDIAN_LANGUAGES,
  DEFAULT_LANGUAGE,
  DEFAULT_RATE,
  resolveVoice,
} from "@/features/stops/services/edgeTtsService";
import {
  checkPremadeAudioDuplicate,
  generatePremadeAudioFile,
  slugifyText,
} from "@/features/premadeAudios/services/premadeAudioService";
import { notify } from "@/core/notifications/notificationService";
import {
  EDGE_TTS_LANGUAGE_OPTIONS,
  EDGE_TTS_SPEED_OPTIONS,
} from "@/shared/utils/ttsOptions";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import {
  Volume2,
  Sparkles,
  Upload,
  Play,
  Pause,
  FileAudio,
  X,
  Save,
  Languages,
  Gauge,
  Pencil,
  FileText,
} from "lucide-react";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface PremadeAudioStudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  audio?: IPremadeAudio | null;
  organizationId?: string | null;
  createdBy?: string | null;
  scopeLabel?: string;
  onSave: (
    payload: {
      referenceText: string;
      announcementText: string;
      file: File | null;
      metadata?: { language?: string; voice?: string; speed?: string };
    },
    existingAudio?: IPremadeAudio
  ) => Promise<void>;
}

export function PremadeAudioStudioDialog({
  open,
  onOpenChange,
  audio,
  organizationId = null,
  createdBy = null,
  scopeLabel,
  onSave,
}: PremadeAudioStudioDialogProps) {
  const isEdit = Boolean(audio);
  const targetOrganizationId = isEdit
    ? (audio?.organization_id ?? null)
    : (organizationId ?? null);
  const targetCreatedBy = isEdit
    ? (audio?.created_by ?? null)
    : (targetOrganizationId ? null : createdBy ?? null);
  const resolvedScopeLabel =
    scopeLabel ||
    (targetOrganizationId
      ? audio?.organization?.name || "Organization"
      : targetCreatedBy
        ? "Personal Library"
        : "Global (Master)");

  const [referenceText, setReferenceText] = useState("");
  const [referenceTextError, setReferenceTextError] = useState("");

  const [announcementText, setAnnouncementText] = useState("");
  const [announcementTextError, setAnnouncementTextError] = useState("");

  const [ttsLanguage, setTtsLanguage] = useState<string>(DEFAULT_LANGUAGE);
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

  // Initialize or reset state on open/audio change
  useEffect(() => {
    if (open) {
      if (audio) {
        setReferenceText(audio.reference_text || "");
        setAnnouncementText(audio.announcement_text || audio.reference_text || "");
        setTtsLanguage(audio.language || DEFAULT_LANGUAGE);
        setTtsRate(audio.speed || DEFAULT_RATE);
      } else {
        setReferenceText("");
        setAnnouncementText("");
        setTtsLanguage(DEFAULT_LANGUAGE);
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
  }, [open, audio]);

  // Handle object URL creation & cleanup for preview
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

  // Clean audio player on unmount
  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.removeAttribute("src");
      }
    };
  }, []);

  // For existing audio in edit mode, compute display filename reflecting Reference Title prefix
  const displayExistingFileName = useMemo(() => {
    if (!audio) return "";
    const ext = audio.file_name?.split(".").pop() || "mp3";
    if (referenceText.trim()) {
      const slug = slugifyText(referenceText.trim());
      return `${slug}.${ext}`;
    }
    return audio.file_name;
  }, [audio, referenceText]);

  // Keep preview audio file name prefix strictly synchronized with Reference Title / Name
  useEffect(() => {
    if (selectedFile && referenceText.trim()) {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "mp3";
      const slug = slugifyText(referenceText.trim()) || "premade-audio";
      if (!selectedFile.name.startsWith(`${slug}-`)) {
        const timestampMatch = selectedFile.name.match(/-(\d+)\.[^.]+$/);
        const ts = timestampMatch ? timestampMatch[1] : Date.now();
        const renamed = new File([selectedFile], `${slug}-${ts}.${ext}`, {
          type: selectedFile.type,
        });
        setSelectedFile(renamed);
      }
    }
  }, [referenceText]);

  const languageItems = EDGE_TTS_LANGUAGE_OPTIONS;

  const speedItems = useMemo(
    () => EDGE_TTS_SPEED_OPTIONS.map((item) => ({ ...item })),
    []
  );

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
          console.warn("[PremadeAudioStudioDialog] Playback error:", err);
          setIsPlayingAudio(false);
        });
    }
  };

  // Generate with Edge-TTS using announcementText for speech and referenceText for file prefix
  const handleGenerate = async () => {
    const trimmedRefText = referenceText.trim();
    const trimmedAnnounceText = announcementText.trim();

    let hasError = false;
    if (!trimmedRefText) {
      setReferenceTextError("Please enter Reference Title / Name (used for audio file prefix).");
      hasError = true;
    } else {
      setReferenceTextError("");
    }

    if (!trimmedAnnounceText) {
      setAnnouncementTextError("Please enter announcement speech text to synthesize.");
      hasError = true;
    } else {
      setAnnouncementTextError("");
    }

    if (hasError) return;
    setGeneralError("");

    try {
      setIsSynthesizing(true);
      const file = await generatePremadeAudioFile(
        trimmedAnnounceText,
        trimmedRefText,
        {
          language: ttsLanguage,
          gender: ttsGender,
          rate: ttsRate,
        }
      );

      setSelectedFile(file);
      notify.success("Synthesized audio announcement using Edge-TTS!");

      // Auto play preview
      const tempUrl = URL.createObjectURL(file);
      togglePlayAudio(tempUrl);
    } catch (err: any) {
      console.error("[PremadeAudioStudioDialog] TTS error:", err);
      setGeneralError(err.message || "Failed to generate audio via Edge-TTS server.");
      notify.error(err.message || "TTS synthesis failed.");
    } finally {
      setIsSynthesizing(false);
    }
  };

  // Handle direct file upload (.mp3, .wav)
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

    const refSlug = referenceText.trim() ? slugifyText(referenceText.trim()) : "";
    const namedFile = refSlug
      ? new File([file], `${refSlug}-${Date.now()}.${ext}`, { type: file.type })
      : file;

    setGeneralError("");
    setSelectedFile(namedFile);

    // If reference text is empty, prefill with file basename
    if (!referenceText.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ");
      setReferenceText(baseName);
    }
    if (!announcementText.trim()) {
      const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ");
      setAnnouncementText(baseName);
    }
  };

  // Validate duplicate & save
  const handleSave = async () => {
    const trimmedRefText = referenceText.trim();
    const trimmedAnnounceText = announcementText.trim() || trimmedRefText;

    let hasError = false;
    if (!trimmedRefText) {
      setReferenceTextError("Reference title / text is required.");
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

    // Require an audio file when creating
    if (!isEdit && !selectedFile) {
      setGeneralError("Please synthesize or upload an audio file first.");
      hasError = true;
    }

    if (hasError) return;

    try {
      setIsCheckingDuplicate(true);
      setGeneralError("");

      // Duplicate check: verify no record with same reference_text exists in this scope
      const isDuplicate = await checkPremadeAudioDuplicate(
        trimmedRefText,
        audio?.id,
        targetOrganizationId,
        targetCreatedBy
      );

      if (isDuplicate) {
        setReferenceTextError(
          `A premade audio with reference text "${trimmedRefText}" already exists. Please choose a distinct title.`
        );
        setIsCheckingDuplicate(false);
        return;
      }

      setIsSaving(true);

      const voiceName = resolveVoice(ttsLanguage, ttsGender);

      await onSave(
        {
          referenceText: trimmedRefText,
          announcementText: trimmedAnnounceText,
          file: selectedFile,
          metadata: {
            language: ttsLanguage,
            voice: voiceName,
            speed: ttsRate,
          },
        },
        audio || undefined
      );

      onOpenChange(false);
    } catch (err: any) {
      console.error("[PremadeAudioStudioDialog] Save error:", err);
      setGeneralError(err.message || "Failed to save premade audio.");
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
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning">
              {isEdit ? <Pencil className="size-4" /> : <Volume2 className="size-4" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle>
                  {isEdit ? "Edit Premade Audio" : "Generate or Upload Premade Audio"}
                </DialogTitle>
                <Badge variant={targetOrganizationId ? "secondary" : "brand"}>
                  {resolvedScopeLabel}
                </Badge>
              </div>
              <DialogDescription>
                {isEdit
                  ? "Update reference identification, announcement speech text, or regenerate audio."
                  : "Synthesize public address announcements using Edge-TTS or upload pre-recorded audio."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <Field data-invalid={Boolean(referenceTextError) || undefined}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="ref-text" className="flex items-center gap-1.5">
                <FileText className="size-3.5 text-brand-text" />
                <span>Reference Title / Name *</span>
              </FieldLabel>
              <span className="text-xs text-muted-foreground">
                Used for table inventory record and file name
              </span>
            </div>
            <Input
              id="ref-text"
              value={referenceText}
              onChange={(e) => {
                setReferenceText(e.target.value);
                if (referenceTextError) setReferenceTextError("");
              }}
              placeholder="e.g. Majestic Arrival Announcement or Route 335E Interchange"
              aria-invalid={Boolean(referenceTextError)}
              autoFocus
            />
            {referenceTextError && <FieldError>{referenceTextError}</FieldError>}
          </Field>

          <Field data-invalid={Boolean(announcementTextError) || undefined}>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="announce-text" className="flex items-center gap-1.5">
                <Volume2 className="size-3.5 text-warning" />
                <span>Announcement Speech Text (Spoken by Edge-TTS) *</span>
              </FieldLabel>
              <span className="text-xs text-muted-foreground">
                Actual speech text synthesized into audio
              </span>
            </div>
            <Textarea
              id="announce-text"
              rows={2}
              value={announcementText}
              onChange={(e) => {
                setAnnouncementText(e.target.value);
                if (announcementTextError) setAnnouncementTextError("");
              }}
              placeholder="e.g. Attention passengers, the next stop is Majestic Bus Station. Please alight towards the left."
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
                  Select dialect, neural voice gender, and transit pacing rate.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-end">
              <Field className="min-w-[170px] flex-1">
                <FieldLabel htmlFor="premade-tts-lang" className="flex items-center gap-1 text-xs">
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
                  <SelectTrigger id="premade-tts-lang" className="w-full">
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
                  <ToggleGroupItem value="female">Female</ToggleGroupItem>
                  <ToggleGroupItem value="male">Male</ToggleGroupItem>
                </ToggleGroup>
              </Field>

              <Field className="w-full shrink-0 sm:w-[130px]">
                <FieldLabel htmlFor="premade-tts-speed" className="flex items-center gap-1 text-xs">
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
                  <SelectTrigger id="premade-tts-speed" className="w-full">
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
                onClick={handleGenerate}
                disabled={isSynthesizing}
                className="w-full shrink-0 sm:w-auto"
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
            </div>
          </div>

          {selectedFile && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/5 p-3">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-success/15 text-success">
                  <FileAudio className="size-4" />
                </div>
                <div className="truncate">
                  <span className="block truncate text-xs font-medium text-foreground">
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
                    variant={isPlayingAudio ? "primary" : "neutral"}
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
                  variant="neutral"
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
                  <span className="block truncate text-xs font-medium text-foreground">
                    {displayExistingFileName}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatFileSize(audio.file_size)} • Current saved announcement audio
                  </span>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                variant={isPlayingAudio ? "primary" : "neutral"}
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
                    <span>Play</span>
                  </>
                )}
              </Button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="neutral"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload data-icon="inline-start" />
                <span>Upload Custom Audio (.mp3, .wav)</span>
              </Button>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                Max 20MB. Audio file is stored in public inventory.
              </span>
            </div>
          </div>

          {generalError && <FieldError>{generalError}</FieldError>}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="neutral"
            onClick={() => onOpenChange(false)}
            disabled={isSaving || isSynthesizing || isCheckingDuplicate}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={
              isSaving ||
              isCheckingDuplicate ||
              isSynthesizing ||
              (!isEdit && !selectedFile) ||
              !referenceText.trim()
            }
          >
            {isCheckingDuplicate ? (
              <>
                <Spinner data-icon="inline-start" />
                <span>Checking Duplicates...</span>
              </>
            ) : isSaving ? (
              <>
                <Spinner data-icon="inline-start" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save data-icon="inline-start" />
                <span>{isEdit ? "Save Changes" : "Save to Audio Inventory"}</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default PremadeAudioStudioDialog;
