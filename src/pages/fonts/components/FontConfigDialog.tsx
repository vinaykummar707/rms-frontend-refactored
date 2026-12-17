import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { cn } from "cn";
import { Check, CopyCheck, Languages, Layers, Save, Type } from "lucide-react";

interface FontConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: ITextConfig | null;
  existingConfigs: ITextConfig[];
  isSubmitting: boolean;
  onSubmitConfig: (payload: ITextConfigCreate, editId?: string) => Promise<void>;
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

export function FontConfigDialog({
  open,
  onOpenChange,
  initialData,
  existingConfigs,
  isSubmitting,
  onSubmitConfig,
}: FontConfigDialogProps) {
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
    formState: { errors },
  } = useForm<FontConfigFormValues>({
    defaultValues: buildFormValues(initialData),
  });

  const watchedConfig = useWatch({ control, name: "config" });

  useEffect(() => {
    if (open) {
      reset(buildFormValues(initialData));
    }
  }, [initialData, open, reset]);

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

  const handleDialogOpenChange = (next: boolean) => {
    if (isSubmitting) return;
    if (!next) {
      setActiveZone("text");
    }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border/80 bg-surface-tinted px-6 py-4">
          <div className="flex items-center gap-3 pr-8">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
              <Type className="size-4.5" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-lg">
                {isEditing ? "Edit Language Font Setting" : "Add Language Font Setting"}
              </DialogTitle>
              <DialogDescription>
                Define LED pixel heights and height-tiered font families across display zones.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(submitForm)}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Language Identity Section */}
            <div className="rounded-xl border border-border/80 bg-surface-tinted/40 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Languages className="size-3.5 text-brand-text" />
                  Language Identity
                </div>
                <Badge variant="brand" className="font-mono text-[11px] tabular-nums">
                  {configuredZoneCount}/{texts.length} zones configured
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.code)}>
                  <FieldLabel htmlFor="font-dialog-code">Language Code</FieldLabel>
                  <Input
                    id="font-dialog-code"
                    placeholder="ex: hi"
                    disabled={isSubmitting}
                    {...register("code")}
                  />
                  <FieldDescription>Indian Language Code (e.g. en, hi, kn, te)</FieldDescription>
                  {errors.code && <FieldError>{errors.code.message}</FieldError>}
                </Field>

                <Field data-invalid={Boolean(errors.name)}>
                  <FieldLabel htmlFor="font-dialog-name">Language Name</FieldLabel>
                  <Input
                    id="font-dialog-name"
                    placeholder="ex: Hindi"
                    disabled={isSubmitting}
                    {...register("name")}
                  />
                  <FieldDescription>Display name shown across route & font tools</FieldDescription>
                  {errors.name && <FieldError>{errors.name.message}</FieldError>}
                </Field>
              </div>
            </div>

            {/* Display Zones Tabs */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Layers className="size-3.5 text-brand-text" />
                  LED Display Zone Mappings
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="neutral"
                  disabled={isSubmitting}
                  onClick={handleCopyActiveToAll}
                  title={`Copy ${FONT_ZONE_META[activeZone].label} values into all 6 zones`}
                >
                  <CopyCheck className="size-3.5" data-icon="inline-start" />
                  Copy {FONT_ZONE_META[activeZone].label} to all zones
                </Button>
              </div>

              <Tabs
                value={activeZone}
                onValueChange={(value) => setActiveZone(value as (typeof texts)[number])}
                className="gap-3"
              >
                <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-3 lg:grid-cols-6">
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
                          <Check aria-hidden="true" className="size-3 shrink-0 text-success" />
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
                      className="rounded-xl border border-border bg-card p-4 shadow-2xs"
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-foreground">
                              {meta.label}
                            </h3>
                            <Badge variant={meta.badgeVariant} className="font-mono text-[10px]">
                              {meta.shortLabel}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {meta.description}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field data-invalid={Boolean(zoneErrors?.fontHeight)}>
                          <FieldLabel htmlFor={`dialog-${zoneKey}-fontHeight`}>
                            Font Height Presets
                          </FieldLabel>
                          <Input
                            id={`dialog-${zoneKey}-fontHeight`}
                            placeholder="7,8,10"
                            disabled={isSubmitting}
                            {...register(`config.${zoneKey}.fontHeight`)}
                          />
                          <FieldDescription>
                            Comma-separated positive heights (e.g. 7,8,10)
                          </FieldDescription>
                          {zoneErrors?.fontHeight && (
                            <FieldError>{zoneErrors.fontHeight.message}</FieldError>
                          )}
                        </Field>

                        <Field data-invalid={Boolean(zoneErrors?.fontFamily8)}>
                          <FieldLabel htmlFor={`dialog-${zoneKey}-fontFamily8`}>
                            Font Family (≤ 8px)
                          </FieldLabel>
                          <Input
                            id={`dialog-${zoneKey}-fontFamily8`}
                            placeholder="Arial"
                            disabled={isSubmitting}
                            {...register(`config.${zoneKey}.fontFamily8`)}
                          />
                          <FieldDescription>Applied when rendered height ≤ 8px</FieldDescription>
                          {zoneErrors?.fontFamily8 && (
                            <FieldError>{zoneErrors.fontFamily8.message}</FieldError>
                          )}
                        </Field>

                        <Field data-invalid={Boolean(zoneErrors?.fontFamily16)}>
                          <FieldLabel htmlFor={`dialog-${zoneKey}-fontFamily16`}>
                            Font Family (9–16px)
                          </FieldLabel>
                          <Input
                            id={`dialog-${zoneKey}-fontFamily16`}
                            placeholder="Arial"
                            disabled={isSubmitting}
                            {...register(`config.${zoneKey}.fontFamily16`)}
                          />
                          <FieldDescription>Applied when height is 9px to 16px</FieldDescription>
                          {zoneErrors?.fontFamily16 && (
                            <FieldError>{zoneErrors.fontFamily16.message}</FieldError>
                          )}
                        </Field>

                        <Field data-invalid={Boolean(zoneErrors?.fontFamily32)}>
                          <FieldLabel htmlFor={`dialog-${zoneKey}-fontFamily32`}>
                            Font Family (&gt; 16px)
                          </FieldLabel>
                          <Input
                            id={`dialog-${zoneKey}-fontFamily32`}
                            placeholder="Arial"
                            disabled={isSubmitting}
                            {...register(`config.${zoneKey}.fontFamily32`)}
                          />
                          <FieldDescription>Applied when height &gt; 16px</FieldDescription>
                          {zoneErrors?.fontFamily32 && (
                            <FieldError>{zoneErrors.fontFamily32.message}</FieldError>
                          )}
                        </Field>
                      </div>
                    </TabsContent>
                  );
                })}
              </Tabs>

              {/* Quick At-a-Glance Overview Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {texts.map((zoneKey) => {
                  const meta = FONT_ZONE_META[zoneKey];
                  const z = watchedConfig?.[zoneKey];
                  const isCurrent = activeZone === zoneKey;
                  const summary =
                    [z?.fontHeight, z?.fontFamily16 || z?.fontFamily8 || z?.fontFamily32]
                      .filter(Boolean)
                      .join(" · ") || "Default fallback";
                  return (
                    <button
                      key={zoneKey}
                      type="button"
                      onClick={() => setActiveZone(zoneKey)}
                      className={cn(
                        "flex flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors",
                        isCurrent
                          ? "border-brand-border bg-brand-subtle/60 text-foreground"
                          : "border-border/75 bg-surface-sunken/35 text-muted-foreground hover:border-border hover:bg-surface-hover"
                      )}
                    >
                      <span className="text-[11px] font-semibold text-foreground">
                        {meta.label}
                      </span>
                      <span className="truncate font-mono text-[10px]">{summary}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="mx-0 mb-0 border-t border-border/80 bg-surface-tinted px-6 py-3.5">
            <Button
              type="button"
              variant="neutral"
              disabled={isSubmitting}
              onClick={() => handleDialogOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Save data-icon="inline-start" />
              )}
              {isEditing
                ? isSubmitting
                  ? "Updating..."
                  : "Update Configuration"
                : isSubmitting
                  ? "Creating..."
                  : "Create Configuration"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
