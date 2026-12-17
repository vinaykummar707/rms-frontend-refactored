import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/core/notifications/notificationService";
import { refreshCurrentAccessProfile } from "@/core/auth/authService";
import {
  fetchAgencyBranding,
  saveAgencyBranding,
} from "@/core/branding/brandingService";
import type {
  AgencyBrandingInput,
  BrandingOwner,
} from "@/core/branding/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, FieldLabel } from "@/components/ui/field";
import { LoaderCircle, WandSparkles } from "lucide-react";

function ownerKey(owner: BrandingOwner): string {
  return "organizationId" in owner
    ? `organization:${owner.organizationId}`
    : `user:${owner.userId}`;
}

export function AgencyBrandingSection({
  owner,
  targetLabel,
}: {
  owner: BrandingOwner;
  targetLabel: string;
}) {
  const queryClient = useQueryClient();
  const key = ownerKey(owner);
  const { data: savedBranding, isLoading } = useQuery({
    queryKey: ["agency-branding", key],
    queryFn: () => fetchAgencyBranding(owner),
  });
  const [draft, setDraft] = useState<AgencyBrandingInput | null>(null);
  const savedForm: AgencyBrandingInput = {
      agency_mode_enabled: Boolean(savedBranding?.agency_mode_enabled),
      display_name: savedBranding?.display_name || "",
      logo_url: savedBranding?.logo_url || "",
      primary_color: savedBranding?.primary_color || "",
      custom_domain: savedBranding?.custom_domain || "",
  };
  const form = draft ?? savedForm;

  const mutation = useMutation({
    mutationFn: () => saveAgencyBranding(owner, form),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["agency-branding", key] });
      await queryClient.invalidateQueries({ queryKey: ["organizations"] });
      await queryClient.invalidateQueries({ queryKey: ["access-registry-regular-customers"] });
      await refreshCurrentAccessProfile();
      notify.success("Agency branding saved");
    },
    onError: (error: unknown) => {
      notify.error(error instanceof Error ? error.message : "Failed to save agency branding");
    },
  });

  const setField = <K extends keyof AgencyBrandingInput>(
    field: K,
    value: AgencyBrandingInput[K]
  ) => setDraft((current) => ({ ...(current ?? savedForm), [field]: value }));

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <WandSparkles className="mt-0.5 size-4 text-brand-text" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">Agency Mode</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Replace Navitronix identity for {targetLabel} across the portal.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {form.agency_mode_enabled ? "Enabled" : "Disabled"}
          </span>
          <Switch
            checked={form.agency_mode_enabled}
            disabled={isLoading || mutation.isPending}
            aria-label={`Enable agency mode for ${targetLabel}`}
            onCheckedChange={(checked) => setField("agency_mode_enabled", checked)}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Loading branding settings…
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`agency-name-${key}`}>Agency display name</FieldLabel>
              <Input
                id={`agency-name-${key}`}
                value={form.display_name || ""}
                onChange={(event) => setField("display_name", event.target.value)}
                placeholder={targetLabel}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`agency-logo-${key}`}>Logo URL</FieldLabel>
              <Input
                id={`agency-logo-${key}`}
                type="url"
                value={form.logo_url || ""}
                onChange={(event) => setField("logo_url", event.target.value)}
                placeholder="https://agency.example/logo.svg"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`agency-color-${key}`}>Primary brand color</FieldLabel>
              <Input
                id={`agency-color-${key}`}
                value={form.primary_color || ""}
                onChange={(event) => setField("primary_color", event.target.value)}
                placeholder="e.g. #0D9488"
                maxLength={7}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`agency-domain-${key}`}>Branded portal hostname</FieldLabel>
              <Input
                id={`agency-domain-${key}`}
                value={form.custom_domain || ""}
                onChange={(event) => setField("custom_domain", event.target.value)}
                placeholder="portal.agency.example"
              />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={isLoading || mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending && <LoaderCircle className="animate-spin" data-icon="inline-start" />}
              Save agency branding
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
