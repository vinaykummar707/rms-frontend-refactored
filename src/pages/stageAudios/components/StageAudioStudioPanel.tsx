import { useState, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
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
  DetailFormFooter,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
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
  Upload,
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

export interface StageAudioStudioPanelProps {
  targetLanguage: ILanguageOption;
  targetStageType: StageType;
  audio?: IStageAudio | null;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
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
  onSaved: () => void;
}

export function StageAudioStudioPanel({
  targetLanguage,
  targetStageType,
  audio,
  onCancel,
  onDirtyChange,
  onSave,
  onSaved,
}: StageAudioStudioPanelProps) {
  const isEdit = Boolean(audio);

  const [languageCode, setLanguageCode] = useState<string>(
    () => audio?.language || targetLanguage.code || DEFAULT_LANGUAGE
  );
  const [stageType, setStageType] = useState<StageType>(
    () => audio?.stage_type || targetStageType
  );
  const [referenceText, setReferenceText] = useState(() =>
    audio
      ? audio.reference_text || ""
      : getDefaultReferenceText(
          targetLanguage.name || "English",
          targetStageType
        )
  );
  const [referenceTextError, setReferenceTextError] = useState("");
  const [announcementText, setAnnouncementText] = useState(() =>
    audio
      ? audio.announcement_text || ""
      : getStagePreset(
          targetLanguage.code || DEFAULT_LANGUAGE,
          targetStageType
        )
  );
  const [announcementTextError, setAnnouncementTextError] = useState("");

  const [ttsGender, setTtsGender] = useState<"female" | "male">("female");
  const [ttsRate, setTtsRate] = useState<string>(
    () => audio?.speed || DEFAULT_RATE
  );

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [generalError, setGeneralError] = useState("");

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const slotKey = `${audio?.id ?? "new"}:${targetLanguage.code}:${targetStageType}`;
  const [prevSlotKey, setPrevSlotKey] = useState(slotKey);
  if (slotKey !== prevSlotKey) {
    setPrevSlotKey(slotKey);
    const lang = audio?.language || targetLanguage.code || DEFAULT_LANGUAGE;
    const stage = audio?.stage_type || targetStageType;
    setLanguageCode(lang);
    setStageType(stage);
    setReferenceText(
      audio
        ? audio.reference_text || ""
        : getDefaultReferenceText(targetLanguage.name || "English", stage)
    );
    setAnnouncementText(
      audio ? audio.announcement_text || "" : getStagePreset(lang, stage)
    );
    setTtsGender("female");
    setTtsRate(audio?.speed || DEFAULT_RATE);
    setReferenceTextError("");
    setAnnouncementTextError("");
    setSelectedFile(null);
    setIsPlayingAudio(false);
    setGeneralError("");
  }

  const previewUrl = useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile]
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const isDirty = useMemo(() => {
    if (selectedFile) return true;
    if (isEdit && audio) {
      return (
        referenceText !== (audio.reference_text || "") ||
        announcementText !== (audio.announcement_text || "")
      );
    }
    return false;
  }, [selectedFile, isEdit, audio, referenceText, announcementText]);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.removeAttribute("src");
      }
    };
  }, []);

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
        .catch(() => setIsPlayingAudio(false));
    }
  };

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
      const tempUrl = URL.createObjectURL(file);
      togglePlayAudio(tempUrl);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to generate audio via Edge-TTS.";
      setGeneralError(msg);
      notify.error(msg);
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase();
    const isMp3 =
      ext === "mp3" || file.type.includes("mpeg") || file.type.includes("mp3");
    const isWav =
      ext === "wav" || file.type.includes("wav") || file.type.includes("wave");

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

    const refSlug = referenceText.trim()
      ? slugifyText(referenceText.trim())
      : stageType;
    const namedFile = new File([file], `${refSlug}-${Date.now()}.${ext}`, {
      type: file.type,
    });
    setGeneralError("");
    setSelectedFile(namedFile);
  };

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

      const isDuplicate = await checkStageAudioDuplicate(
        languageCode,
        stageType,
        audio?.id
      );

      if (isDuplicate) {
        setGeneralError(
          `An audio announcement for stage "${stageType}" in "${languageCode}" already exists.`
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

      onDirtyChange(false);
      onSaved();
    } catch (err: unknown) {
      setGeneralError(
        err instanceof Error ? err.message : "Failed to save stage audio."
      );
    } finally {
      setIsCheckingDuplicate(false);
      setIsSaving(false);
    }
  };

  return (
    <DetailWorkspacePanel
      mode={isEdit ? "edit" : "create"}
      icon={isEdit ? <Pencil /> : <Radio />}
      title={
        isEdit
          ? `Edit ${currentLanguage.name} — ${currentStageMeta.label}`
          : `Configure ${currentLanguage.name} — ${currentStageMeta.label}`
      }
      subtitle={`Waypoint stage announcement leading clip for ${currentLanguage.name} (${currentLanguage.nativeName})`}
      badges={
        <>
          <Badge variant="outline" className={currentStageMeta.color}>
            {currentStageMeta.label}
          </Badge>
          <Badge variant="secondary" className="font-mono uppercase">
            {languageCode}
          </Badge>
        </>
      }
      footer={
        <DetailFormFooter
          onCancel={onCancel}
          onSubmit={handleSave}
          submitLabel={isEdit ? "Save Stage Audio" : "Create Stage Audio"}
          submittingLabel={
            isCheckingDuplicate ? "Checking..." : "Saving..."
          }
          isSubmitting={isSaving || isCheckingDuplicate}
          submitDisabled={isSynthesizing}
          isDirty={isDirty}
        />
      }
    >
      <input
        type="file"
        ref={fileInputRef}
        accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav"
        className="hidden"
        onChange={handleFileChange}
      />

      {generalError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{generalError}</AlertDescription>
        </Alert>
      )}

      <DetailSection
        title="Stage Announcement Script"
        description="Reference identifier and native script spoken before the stop name."
        icon={<FileText />}
        actions={
          nativePreset && announcementText !== nativePreset ? (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => setAnnouncementText(nativePreset)}
            >
              <Lightbulb data-icon="inline-start" />
              Use Native Preset
            </Button>
          ) : undefined
        }
      >
        <FieldGroup>
          <Field data-invalid={Boolean(referenceTextError) || undefined}>
            <FieldLabel htmlFor="stage-ref-text">
              Reference Title / Name *
            </FieldLabel>
            <Input
              id="stage-ref-text"
              value={referenceText}
              onChange={(e) => {
                setReferenceText(e.target.value);
                if (referenceTextError) setReferenceTextError("");
              }}
              aria-invalid={Boolean(referenceTextError)}
              autoFocus
            />
            {referenceTextError && <FieldError>{referenceTextError}</FieldError>}
          </Field>

          <Field data-invalid={Boolean(announcementTextError) || undefined}>
            <FieldLabel htmlFor="stage-announce-text">
              Announcement Speech Text (Spoken by Edge-TTS) *
            </FieldLabel>
            <Textarea
              id="stage-announce-text"
              rows={3}
              value={announcementText}
              onChange={(e) => {
                setAnnouncementText(e.target.value);
                if (announcementTextError) setAnnouncementTextError("");
              }}
              aria-invalid={Boolean(announcementTextError)}
            />
            {announcementTextError && (
              <FieldError>{announcementTextError}</FieldError>
            )}
          </Field>
        </FieldGroup>
      </DetailSection>

      <DetailSection
        title="Edge-TTS Synthesis & Upload"
        description="Synthesize voice clip in the selected Indian language or upload a studio recording."
        icon={<Sparkles />}
        tone="info"
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel>Voice Gender</FieldLabel>
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                value={[ttsGender]}
                onValueChange={(next) => {
                  const val = next[0];
                  if (val === "female" || val === "male") setTtsGender(val);
                }}
                className="w-full"
              >
                <ToggleGroupItem value="female" className="flex-1">
                  Female
                </ToggleGroupItem>
                <ToggleGroupItem value="male" className="flex-1">
                  Male
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <Field>
              <FieldLabel className="flex items-center gap-1.5">
                <Gauge className="size-3.5 text-muted-foreground" />
                Speed
              </FieldLabel>
              <Select
                value={ttsRate}
                onValueChange={(val) => val && setTtsRate(val)}
                items={speedItems}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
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
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              onClick={handleGenerate}
              disabled={isSynthesizing || isSaving}
            >
              {isSynthesizing ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Synthesizing...
                </>
              ) : (
                <>
                  <Sparkles data-icon="inline-start" />
                  Synthesize with Edge-TTS
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSynthesizing || isSaving}
            >
              <Upload data-icon="inline-start" />
              Upload .mp3 / .wav
            </Button>
          </div>

          {(selectedFile && previewUrl) || (isEdit && audio?.url) ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3">
              <div className="flex min-w-0 items-center gap-3">
                <Button
                  type="button"
                  size="icon-sm"
                  onClick={() =>
                    togglePlayAudio(previewUrl || audio?.url || "")
                  }
                  aria-label={isPlayingAudio ? "Pause audio" : "Play audio"}
                >
                  {isPlayingAudio ? <Pause /> : <Play />}
                </Button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileAudio className="size-3.5 shrink-0 text-brand-text" />
                    <span className="truncate font-mono text-xs font-semibold text-foreground">
                      {selectedFile ? selectedFile.name : displayExistingFileName}
                    </span>
                    <Badge
                      variant={selectedFile ? "brand" : "secondary"}
                      className="text-[10px]"
                    >
                      {selectedFile ? "New / Staged" : "Current"}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {selectedFile
                      ? formatFileSize(selectedFile.size)
                      : "Stored in repository"}
                  </span>
                </div>
              </div>

              {selectedFile && (
                <Button
                  type="button"
                  variant="neutral"
                  size="icon-xs"
                  onClick={() => {
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  aria-label="Remove staged audio"
                >
                  <X />
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </DetailSection>
    </DetailWorkspacePanel>
  );
}
