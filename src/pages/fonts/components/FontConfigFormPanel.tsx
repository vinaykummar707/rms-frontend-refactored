import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DetailFormFooter,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
import {
  createEmptyTextConfigStructure,
  FONT_ZONE_META,
  fontConfigFormSchema,
  type FontConfigFormValues,
  hasDuplicateLanguageCode,
  normalizeFontHeightList,
  parseFontConfigStructure,
} from "@/features/fontSettings/schemas/fontConfig.schema";
import {
  type ITextConfig,
  type ITextConfigCreate,
  texts,
} from "@/shared/types/textConfig";
import { Check, CopyCheck, Languages, Layers, Type } from "lucide-react";

interface FontConfigFormPanelProps {
  initialData: ITextConfig | null;
  existingConfigs: ITextConfig[];
  isSubmitting: boolean;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSubmitConfig: (
    payload: ITextConfigCreate,
    editId?: string
  ) => Promise<void>;
}

function buildFormValues(initialData: ITextConfig | null): FontConfigFormValues {
  if (!initialData) {
    return {
      code: "",
      name: "",
      config: createEmptyTextConfigStructure(),
    };
  }
  return {
    code: initialData.code ?? "",
    name: initialData.name ?? "",
    config: parseFontConfigStructure(
      typeof initialData.config === "string" ||
        (initialData.config && typeof initialData.config === "object")
        ? initialData.config
        : undefined
    ),
  };
}

export function FontConfigFormPanel({
  initialData,
  existingConfigs,
  isSubmitting,
  onCancel,
  onDirtyChange,
  onSubmitConfig,
}: FontConfigFormPanelProps) {
  const isEditing = Boolean(initialData);
  const [activeZone, setActiveZone] = useState<(typeof texts)[number]>("text");

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    setError,
    getValues,
    formState: { errors, isDirty },
  } = useForm<FontConfigFormValues>({
    defaultValues: buildFormValues(initialData),
  });

  const watchedConfig = useWatch({ control, name: "config" });

  const [prevInitialId, setPrevInitialId] = useState(initialData?.id ?? null);
  if ((initialData?.id ?? null) !== prevInitialId) {
    setPrevInitialId(initialData?.id ?? null);
    setActiveZone("text");
  }

  useEffect(() => {
    reset(buildFormValues(initialData));
  }, [initialData, reset]);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const configuredZoneCount = texts.filter((zoneKey) => {
    const z = watchedConfig?.[zoneKey];
    return Boolean(
      z?.fontHeight?.trim() ||
        z?.fontFamily8?.trim() ||
        z?.fontFamily16?.trim() ||
        z?.fontFamily32?.trim()
    );
  }).length;

  const handleCopyActiveToAll = () => {
    const source = getValues(`config.${activeZone}`);
    for (const targetKey of texts) {
      if (targetKey === activeZone) continue;
      setValue(`config.${targetKey}`, { ...source }, { shouldDirty: true });
    }
  };

  const submitForm = async (values: FontConfigFormValues) => {
    const parsed = fontConfigFormSchema.safeParse(values);
    if (!parsed.success) {
      let firstInvalidZone: (typeof texts)[number] | null = null;
      for (const issue of parsed.error.issues) {
        const path = issue.path.join(".") as Parameters<typeof setError>[0];
        setError(path, { type: "manual", message: issue.message });
        if (
          !firstInvalidZone &&
          issue.path[0] === "config" &&
          typeof issue.path[1] === "string" &&
          (texts as readonly string[]).includes(issue.path[1])
        ) {
          firstInvalidZone = issue.path[1] as (typeof texts)[number];
        }
      }
      if (firstInvalidZone) setActiveZone(firstInvalidZone);
      return;
    }

    if (
      hasDuplicateLanguageCode(
        parsed.data.code,
        existingConfigs,
        initialData?.id ?? null
      )
    ) {
      setError("code", {
        type: "manual",
        message: `Language code "${parsed.data.code}" already exists`,
      });
      return;
    }

    const normalizedConfig = createEmptyTextConfigStructure();
    for (const key of texts) {
      const zone = parsed.data.config[key];
      normalizedConfig[key] = {
        fontHeight: normalizeFontHeightList(zone.fontHeight),
        fontFamily8: zone.fontFamily8.trim(),
        fontFamily16: zone.fontFamily16.trim(),
        fontFamily32: zone.fontFamily32.trim(),
      };
    }

    const payload: ITextConfigCreate = {
      code: parsed.data.code.trim(),
      name: parsed.data.name.trim(),
      config: normalizedConfig,
    };

    await onSubmitConfig(payload, initialData?.id);
  };

  return (
    <DetailWorkspacePanel
      mode={isEditing ? "edit" : "create"}
      icon={<Type />}
      title={
        isEditing
          ? `Edit ${initialData?.name || "Language Setting"}`
          : "Add Language Font Setting"
      }
      subtitle="Define LED pixel heights and height-tiered font families across all 6 display zones."
      badges={
        <Badge variant="brand" className="font-mono text-[11px] tabular-nums">
          {configuredZoneCount}/{texts.length} zones configured
        </Badge>
      }
      footer={
        <DetailFormFooter
          formId="font-config-workspace-form"
          onCancel={onCancel}
          submitLabel={isEditing ? "Save Changes" : "Create Setting"}
          submittingLabel={isEditing ? "Saving..." : "Creating..."}
          isSubmitting={isSubmitting}
          isDirty={isDirty}
        />
      }
    >
      <form
        id="font-config-workspace-form"
        onSubmit={handleSubmit(submitForm)}
        className="flex flex-col gap-5"
        noValidate
      >
        <DetailSection
          title="Language Identity"
          description="ISO/Indian language code and human-readable display name."
          icon={<Languages />}
        >
          <div className="grid grid-cols-2 gap-4">
            <Field data-invalid={Boolean(errors.code) || undefined}>
              <FieldLabel htmlFor="font-form-code">Language Code *</FieldLabel>
              <Input
                id="font-form-code"
                placeholder="ex: hi"
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.code)}
                {...register("code")}
              />
              <FieldDescription>
                Indian Language Code (e.g. en, hi, kn, te)
              </FieldDescription>
              {errors.code && <FieldError>{errors.code.message}</FieldError>}
            </Field>

            <Field data-invalid={Boolean(errors.name) || undefined}>
              <FieldLabel htmlFor="font-form-name">Language Name *</FieldLabel>
              <Input
                id="font-form-name"
                placeholder="ex: Hindi"
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.name)}
                {...register("name")}
              />
              <FieldDescription>
                Display name shown across route &amp; font tools
              </FieldDescription>
              {errors.name && <FieldError>{errors.name.message}</FieldError>}
            </Field>
          </div>
        </DetailSection>

        <DetailSection
          title="LED Display Zone Mappings"
          description="Configure font height presets and height-tiered font families for each signboard zone."
          icon={<Layers />}
          tone="info"
          actions={
            <Button
              type="button"
              size="xs"
              variant="neutral"
              disabled={isSubmitting}
              onClick={handleCopyActiveToAll}
              title={`Copy ${FONT_ZONE_META[activeZone].label} values into all 6 zones`}
            >
              <CopyCheck data-icon="inline-start" />
              Copy {FONT_ZONE_META[activeZone].label} to all zones
            </Button>
          }
        >
          <div className="flex flex-col gap-4">
            <Tabs
              value={activeZone}
              onValueChange={(value) =>
                setActiveZone(value as (typeof texts)[number])
              }
              className="gap-3"
            >
              <TabsList className="grid h-auto w-full grid-cols-6 gap-1 p-1">
                {texts.map((zoneKey) => {
                  const meta = FONT_ZONE_META[zoneKey];
                  const zoneValues = watchedConfig?.[zoneKey];
                  const hasCustom = Boolean(
                    zoneValues?.fontHeight?.trim() ||
                      zoneValues?.fontFamily8?.trim() ||
                      zoneValues?.fontFamily16?.trim() ||
                      zoneValues?.fontFamily32?.trim()
                  );
                  const zoneErrors = errors.config?.[zoneKey];
                  const hasError = Boolean(
                    zoneErrors?.fontHeight ||
                      zoneErrors?.fontFamily8 ||
                      zoneErrors?.fontFamily16 ||
                      zoneErrors?.fontFamily32
                  );

                  return (
                    <TabsTrigger
                      key={zoneKey}
                      value={zoneKey}
                      className="relative justify-between gap-1 px-2 py-1.5 text-xs"
                    >
                      <span className="truncate">{meta.label}</span>
                      {hasError ? (
                        <span
                          aria-label="Validation error"
                          className="size-2 shrink-0 rounded-full bg-destructive"
                        />
                      ) : hasCustom ? (
                        <Check
                          aria-hidden="true"
                          className="size-3 shrink-0 text-success"
                        />
                      ) : null}
                    </TabsTrigger>
                  );
                })}
              </TabsList>

              {texts.map((zoneKey) => {
                const meta = FONT_ZONE_META[zoneKey];
                const zoneErrors = errors.config?.[zoneKey];
                return (
                  <TabsContent
                    key={zoneKey}
                    value={zoneKey}
                    className="rounded-xl border border-border bg-muted/40 p-4"
                  >
                    <div className="mb-4 flex items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-semibold text-foreground">
                            {meta.label}
                          </h4>
                          <Badge
                            variant={meta.badgeVariant}
                            className="font-mono text-[10px]"
                          >
                            {meta.shortLabel}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {meta.description}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <Field data-invalid={Boolean(zoneErrors?.fontHeight) || undefined}>
                        <FieldLabel htmlFor={`form-${zoneKey}-fontHeight`}>
                          Font Height Presets
                        </FieldLabel>
                        <Input
                          id={`form-${zoneKey}-fontHeight`}
                          placeholder="7,8,10"
                          disabled={isSubmitting}
                          aria-invalid={Boolean(zoneErrors?.fontHeight)}
                          {...register(`config.${zoneKey}.fontHeight`)}
                        />
                        <FieldDescription>
                          Comma-separated positive heights (e.g. 7,8,10)
                        </FieldDescription>
                        {zoneErrors?.fontHeight && (
                          <FieldError>{zoneErrors.fontHeight.message}</FieldError>
                        )}
                      </Field>

                      <Field data-invalid={Boolean(zoneErrors?.fontFamily8) || undefined}>
                        <FieldLabel htmlFor={`form-${zoneKey}-fontFamily8`}>
                          Font Family (≤ 8px)
                        </FieldLabel>
                        <Input
                          id={`form-${zoneKey}-fontFamily8`}
                          placeholder="Arial"
                          disabled={isSubmitting}
                          aria-invalid={Boolean(zoneErrors?.fontFamily8)}
                          {...register(`config.${zoneKey}.fontFamily8`)}
                        />
                        <FieldDescription>
                          Applied when rendered height ≤ 8px
                        </FieldDescription>
                        {zoneErrors?.fontFamily8 && (
                          <FieldError>{zoneErrors.fontFamily8.message}</FieldError>
                        )}
                      </Field>

                      <Field data-invalid={Boolean(zoneErrors?.fontFamily16) || undefined}>
                        <FieldLabel htmlFor={`form-${zoneKey}-fontFamily16`}>
                          Font Family (9–16px)
                        </FieldLabel>
                        <Input
                          id={`form-${zoneKey}-fontFamily16`}
                          placeholder="Arial"
                          disabled={isSubmitting}
                          aria-invalid={Boolean(zoneErrors?.fontFamily16)}
                          {...register(`config.${zoneKey}.fontFamily16`)}
                        />
                        <FieldDescription>
                          Applied when height is 9px to 16px
                        </FieldDescription>
                        {zoneErrors?.fontFamily16 && (
                          <FieldError>{zoneErrors.fontFamily16.message}</FieldError>
                        )}
                      </Field>

                      <Field data-invalid={Boolean(zoneErrors?.fontFamily32) || undefined}>
                        <FieldLabel htmlFor={`form-${zoneKey}-fontFamily32`}>
                          Font Family (&gt; 16px)
                        </FieldLabel>
                        <Input
                          id={`form-${zoneKey}-fontFamily32`}
                          placeholder="Arial"
                          disabled={isSubmitting}
                          aria-invalid={Boolean(zoneErrors?.fontFamily32)}
                          {...register(`config.${zoneKey}.fontFamily32`)}
                        />
                        <FieldDescription>
                          Applied when height &gt; 16px
                        </FieldDescription>
                        {zoneErrors?.fontFamily32 && (
                          <FieldError>{zoneErrors.fontFamily32.message}</FieldError>
                        )}
                      </Field>
                    </div>
                  </TabsContent>
                );
              })}
            </Tabs>

            {/* Quick Zone Overview Strip */}
            <div className="grid grid-cols-3 gap-2">
              {texts.map((zoneKey) => {
                const meta = FONT_ZONE_META[zoneKey];
                const z = watchedConfig?.[zoneKey];
                const isCurrent = activeZone === zoneKey;
                const summary =
                  [
                    z?.fontHeight,
                    z?.fontFamily16 || z?.fontFamily8 || z?.fontFamily32,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Default fallback";
                return (
                  <button
                    key={zoneKey}
                    type="button"
                    onClick={() => setActiveZone(zoneKey)}
                    className={cn(
                      "flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      isCurrent
                        ? "border-brand-border bg-brand-subtle/60"
                        : "border-border bg-card hover:bg-surface-hover"
                    )}
                  >
                    <span className="text-xs font-semibold text-foreground">
                      {meta.label}
                    </span>
                    <span className="truncate font-mono text-[11px] text-muted-foreground">
                      {summary}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </DetailSection>
      </form>
    </DetailWorkspacePanel>
  );
}
