import { useState, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  Languages,
  Gauge,
  Pencil,
  FileText,
  AlertCircle,
} from "lucide-react";

function formatFileSize(bytes?: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface PremadeAudioStudioPanelProps {
  audio?: IPremadeAudio | null;
  organizationId?: string | null;
  createdBy?: string | null;
  scopeLabel?: string;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSave: (
    payload: {
      referenceText: string;
      announcementText: string;
      file: File | null;
      metadata?: { language?: string; voice?: string; speed?: string };
    },
    existingAudio?: IPremadeAudio
  ) => Promise<void>;
  onSaved: () => void;
}

export function PremadeAudioStudioPanel({
  audio,
  organizationId = null,
  createdBy = null,
  scopeLabel,
  onCancel,
  onDirtyChange,
  onSave,
  onSaved,
}: PremadeAudioStudioPanelProps) {
  const isEdit = Boolean(audio);
  const targetOrganizationId = isEdit
    ? (audio?.organization_id ?? null)
    : (organizationId ?? null);
  const targetCreatedBy = isEdit
    ? (audio?.created_by ?? null)
    : targetOrganizationId
      ? null
      : (createdBy ?? null);
  const resolvedScopeLabel =
    scopeLabel ||
    (targetOrganizationId
      ? audio?.organization?.name || "Organization"
      : targetCreatedBy
        ? "Personal Library"
        : "Global (Master)");

  const [referenceText, setReferenceText] = useState(
    () => audio?.reference_text || ""
  );
  const [referenceTextError, setReferenceTextError] = useState("");
  const [announcementText, setAnnouncementText] = useState(
    () => audio?.announcement_text || audio?.reference_text || ""
  );
  const [announcementTextError, setAnnouncementTextError] = useState("");

  const [ttsLanguage, setTtsLanguage] = useState<string>(
    () => audio?.language || DEFAULT_LANGUAGE
  );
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

  const [prevAudioKey, setPrevAudioKey] = useState(`${audio?.id ?? "new"}:${isEdit}`);
  const audioKey = `${audio?.id ?? "new"}:${isEdit}`;
  if (audioKey !== prevAudioKey) {
    setPrevAudioKey(audioKey);
    setReferenceText(audio?.reference_text || "");
    setAnnouncementText(audio?.announcement_text || audio?.reference_text || "");
    setTtsLanguage(audio?.language || DEFAULT_LANGUAGE);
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
        announcementText !==
          (audio.announcement_text || audio.reference_text || "")
      );
    }
    return Boolean(referenceText.trim() || announcementText.trim());
  }, [isEdit, audio, referenceText, announcementText, selectedFile]);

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

  const displayExistingFileName = useMemo(() => {
    if (!audio) return "";
    const ext = audio.file_name?.split(".").pop() || "mp3";
    if (referenceText.trim()) {
      const slug = slugifyText(referenceText.trim());
      return `${slug}.${ext}`;
    }
    return audio.file_name;
  }, [audio, referenceText]);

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
        .catch(() => setIsPlayingAudio(false));
    }
  };

  const handleGenerate = async () => {
    const trimmedRefText = referenceText.trim();
    const trimmedAnnounceText = announcementText.trim();

    let hasError = false;
    if (!trimmedRefText) {
      setReferenceTextError(
        "Please enter Reference Title / Name (used for audio file prefix)."
      );
      hasError = true;
    } else {
      setReferenceTextError("");
    }

    if (!trimmedAnnounceText) {
      setAnnouncementTextError(
        "Please enter announcement speech text to synthesize."
      );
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
      const tempUrl = URL.createObjectURL(file);
      togglePlayAudio(tempUrl);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to generate audio via Edge-TTS server.";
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
      : "";
    const namedFile = refSlug
      ? new File([file], `${refSlug}-${Date.now()}.${ext}`, { type: file.type })
      : file;

    setGeneralError("");
    setSelectedFile(namedFile);

    if (!referenceText.trim()) {
      const baseName = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[-_]+/g, " ");
      setReferenceText(baseName);
    }
    if (!announcementText.trim()) {
      const baseName = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[-_]+/g, " ");
      setAnnouncementText(baseName);
    }
  };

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
    if (!isEdit && !selectedFile) {
      setGeneralError("Please synthesize or upload an audio file first.");
      hasError = true;
    }

    if (hasError) return;

    try {
      setIsCheckingDuplicate(true);
      setGeneralError("");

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

      onDirtyChange(false);
      onSaved();
    } catch (err: unknown) {
      setGeneralError(
        err instanceof Error ? err.message : "Failed to save premade audio."
      );
    } finally {
      setIsCheckingDuplicate(false);
      setIsSaving(false);
    }
  };

  return (
    <DetailWorkspacePanel
      mode={isEdit ? "edit" : "create"}
      icon={isEdit ? <Pencil /> : <Volume2 />}
      title={
        isEdit
          ? `Edit ${audio?.reference_text || "Premade Audio"}`
          : "Generate or Upload Premade Audio"
      }
      subtitle={
        isEdit
          ? "Update reference identification, announcement speech text, or regenerate audio."
          : "Synthesize public address announcements using Edge-TTS or upload pre-recorded audio."
      }
      badges={
        <Badge variant={targetOrganizationId ? "secondary" : "brand"}>
          {resolvedScopeLabel}
        </Badge>
      }
      footer={
        <DetailFormFooter
          onCancel={onCancel}
          onSubmit={handleSave}
          submitLabel={isEdit ? "Save Changes" : "Save Audio"}
          submittingLabel={
            isCheckingDuplicate ? "Checking duplicates..." : "Saving..."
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
        title="Announcement Metadata & Script"
        description="Reference title for library lookup and actual spoken announcement text."
        icon={<FileText />}
      >
        <FieldGroup>
          <Field data-invalid={Boolean(referenceTextError) || undefined}>
            <FieldLabel htmlFor="premade-ref-text">
              Reference Title / Name *
            </FieldLabel>
            <Input
              id="premade-ref-text"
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
            <FieldLabel htmlFor="premade-announce-text">
              Announcement Speech Text (Spoken by Edge-TTS) *
            </FieldLabel>
            <Textarea
              id="premade-announce-text"
              rows={3}
              value={announcementText}
              onChange={(e) => {
                setAnnouncementText(e.target.value);
                if (announcementTextError) setAnnouncementTextError("");
              }}
              placeholder="Enter exact speech script to synthesize..."
              aria-invalid={Boolean(announcementTextError)}
            />
            {announcementTextError && (
              <FieldError>{announcementTextError}</FieldError>
            )}
          </Field>
        </FieldGroup>
      </DetailSection>

      <DetailSection
        title="Edge-TTS Synthesis Studio & File Upload"
        description="Generate clear neural voice audio or upload a custom .mp3 / .wav recording."
        icon={<Sparkles />}
        tone="info"
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <Field>
              <FieldLabel className="flex items-center gap-1.5">
                <Languages className="size-3.5 text-muted-foreground" />
                Language
              </FieldLabel>
              <Select
                value={ttsLanguage}
                onValueChange={(val) => val && setTtsLanguage(val)}
                items={EDGE_TTS_LANGUAGE_OPTIONS}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Language">
                    {(val) =>
                      INDIAN_LANGUAGES.find((l) => l.code === val)?.name || val
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {INDIAN_LANGUAGES.map((lang) => (
                      <SelectItem key={lang.code} value={lang.code}>
                        {lang.name} ({lang.nativeName})
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>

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
                  Synthesizing Speech...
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

          {/* Active / Staged Audio Preview */}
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
                    <Badge variant={selectedFile ? "brand" : "secondary"} className="text-[10px]">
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
