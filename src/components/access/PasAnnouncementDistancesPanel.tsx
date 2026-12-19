import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Database,
  RotateCcw,
  Route as RouteIcon,
  Save,
  Volume2,
} from "lucide-react";
import {
  fetchPasAnnouncementDistancesConfig,
  updatePasAnnouncementDistancesConfig,
} from "@/core/access/accessService";
import { refreshCurrentAccessProfile } from "@/core/auth/authService";
import { notify } from "@/core/notifications/notificationService";
import {
  DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
  resolvePasBucketForLegMeters,
  type PasAnnouncementDistancesConfig,
  type PasDistanceBucket,
} from "@/features/routes/utils/pasAnnouncementDistances";
import { DetailSection } from "@/components/master-detail";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

const FIELD_META: ReadonlyArray<{
  key: "current_m" | "next_m" | "arriving_m";
  label: string;
  hint: string;
  badgeVariant: "success" | "info" | "warning";
}> = [
  {
    key: "current_m",
    label: "Current Stop (m)",
    hint: "0 = exact stop pin",
    badgeVariant: "success",
  },
  {
    key: "next_m",
    label: "Next Stop (m)",
    hint: "After leaving stop",
    badgeVariant: "info",
  },
  {
    key: "arriving_m",
    label: "Arriving Stop (m)",
    hint: "Before next stop",
    badgeVariant: "warning",
  },
];

type TriggerField = (typeof FIELD_META)[number]["key"];

const EXAMPLE_ROUTE_LEGS = [
  { id: "leg-1", from: "Main Terminal", to: "City Market", distanceM: 400, distanceLabel: "400 m" },
  { id: "leg-2", from: "City Market", to: "Railway Junction", distanceM: 1500, distanceLabel: "1.5 km" },
  { id: "leg-3", from: "Railway Junction", to: "Highway Toll Plaza", distanceM: 7000, distanceLabel: "7 km" },
] as const;

export function PasAnnouncementDistancesPanel() {
  const queryClient = useQueryClient();
  const [draftConfig, setDraftConfig] = useState<PasAnnouncementDistancesConfig | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["access", "pas-announcement-distances"],
    queryFn: fetchPasAnnouncementDistancesConfig,
    staleTime: 60_000,
  });

  const activeConfig = draftConfig ?? data?.config ?? DEFAULT_PAS_ANNOUNCEMENT_DISTANCES;
  const isDirty = Boolean(draftConfig);
  const migrated = data?.migrated ?? true;

  const saveMutation = useMutation({
    mutationFn: (config: PasAnnouncementDistancesConfig) =>
      updatePasAnnouncementDistancesConfig(config),
    onSuccess: async (saved) => {
      queryClient.setQueryData(["access", "pas-announcement-distances"], {
        migrated: true,
        config: saved,
      });
      setDraftConfig(null);
      await refreshCurrentAccessProfile();
      notify.success("Global PAS announcement distance rules saved");
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to save PAS distance rules";
      notify.error(msg);
    },
  });

  function updateBucketField(bucketId: string, field: TriggerField, rawValue: string) {
    const numeric = rawValue === "" ? 0 : Math.max(0, Math.round(Number(rawValue)));
    if (!Number.isFinite(numeric)) return;
    const base = draftConfig ?? data?.config ?? DEFAULT_PAS_ANNOUNCEMENT_DISTANCES;
    const nextBuckets: PasDistanceBucket[] = base.buckets.map((bucket) =>
      bucket.id === bucketId ? { ...bucket, [field]: numeric } : bucket,
    );
    setDraftConfig({ ...base, buckets: nextBuckets });
  }

  function resetToDefaults() {
    setDraftConfig({
      ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
      buckets: DEFAULT_PAS_ANNOUNCEMENT_DISTANCES.buckets.map((b) => ({ ...b })),
    });
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {!migrated && (
        <Alert variant="warning">
          <Database className="size-4" />
          <AlertTitle>Database Migration Required</AlertTitle>
          <AlertDescription>
            Run{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              supabase/migrations/20261215_pas_announcement_distances.sql
            </code>{" "}
            in Supabase to persist global PAS announcement distance rules and V2 route storage.
          </AlertDescription>
        </Alert>
      )}

      {/* 1. Distance Trigger Buckets (Card Grid matching Role / Feature Tabs) */}
      <DetailSection
        title="Distance Trigger Rules"
        description="Inter-stop distance ranges (in meters) controlling Current, Next, and Arriving announcements across all PAS-enabled organizations and V2 route exports."
        icon={<Volume2 />}
        tone="brand"
        actions={
          <div className="flex items-center gap-2">
            {isDirty && <Badge variant="warning">Unsaved changes</Badge>}
            <Button
              type="button"
              variant="neutral"
              size="xs"
              disabled={saveMutation.isPending}
              onClick={resetToDefaults}
            >
              <RotateCcw data-icon="inline-start" />
              Reset Defaults
            </Button>
            <Button
              type="button"
              size="xs"
              disabled={!isDirty || !migrated || saveMutation.isPending}
              onClick={() => saveMutation.mutate(activeConfig)}
            >
              {saveMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Save data-icon="inline-start" />
              )}
              {saveMutation.isPending ? "Saving..." : "Save Rules"}
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          {activeConfig.buckets.map((bucket) => (
            <div
              key={bucket.id}
              className="flex flex-col gap-3 rounded-xl border border-brand-border/75 bg-surface-tinted p-3.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <div className="flex items-center gap-2">
                  <Badge variant="brand" className="font-mono text-xs tabular-nums">
                    {bucket.label}
                  </Badge>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {bucket.min_distance_m}–{bucket.max_distance_m ?? "∞"} m
                  </span>
                </div>
                <span className="text-[11px] font-medium text-muted-foreground">
                  Leg Range
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {FIELD_META.map((field) => (
                  <Field key={field.key}>
                    <FieldLabel
                      htmlFor={`pas-${bucket.id}-${field.key}`}
                      className="flex flex-col items-start gap-0.5 text-xs"
                    >
                      <span className="font-semibold text-foreground">
                        {field.label}
                      </span>
                      <span className="text-[10px] font-normal text-muted-foreground">
                        {field.hint}
                      </span>
                    </FieldLabel>
                    <Input
                      id={`pas-${bucket.id}-${field.key}`}
                      type="number"
                      min={0}
                      step={10}
                      disabled={!migrated || saveMutation.isPending}
                      aria-label={`${bucket.label} ${field.key}`}
                      value={bucket[field.key]}
                      onChange={(e) =>
                        updateBucketField(bucket.id, field.key, e.target.value)
                      }
                      className="font-mono text-xs tabular-nums"
                    />
                  </Field>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DetailSection>

      {/* 2. Live Example Route Preview */}
      <DetailSection
        title="Live Route Simulation Preview"
        description="Main Terminal → City Market → Railway Junction → Highway Toll Plaza — updates live as you edit values above."
        icon={<RouteIcon />}
        tone="info"
        actions={<Badge variant="info">Live Preview</Badge>}
      >
        <div className="grid grid-cols-3 gap-3">
          {EXAMPLE_ROUTE_LEGS.map((leg, index) => {
            const rule = resolvePasBucketForLegMeters(activeConfig, leg.distanceM);
            const currentText =
              rule.current_m === 0
                ? `Right at ${leg.from} (0 m)`
                : `Within ${rule.current_m} m of ${leg.from}`;
            return (
              <div
                key={leg.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                  <span className="truncate font-semibold text-foreground">
                    Leg {index + 1}: {leg.from} &rarr; {leg.to}
                  </span>
                  <Badge variant="secondary" className="shrink-0 font-mono text-[10px] tabular-nums">
                    {leg.distanceLabel} ({rule.label})
                  </Badge>
                </div>

                <ol className="flex flex-col gap-2 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <Badge variant="success" className="mt-0.5 shrink-0 text-[10px]">
                      Current
                    </Badge>
                    <span>
                      <strong className="text-foreground">{currentText}</strong> — &ldquo;Current stop: {leg.from}&rdquo;
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Badge variant="info" className="mt-0.5 shrink-0 text-[10px]">
                      Next
                    </Badge>
                    <span>
                      After <strong className="text-foreground">{rule.next_m} m</strong> past {leg.from} — &ldquo;Next stop: {leg.to}&rdquo;
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Badge variant="warning" className="mt-0.5 shrink-0 text-[10px]">
                      Arriving
                    </Badge>
                    <span>
                      At <strong className="text-foreground">{rule.arriving_m} m</strong> before {leg.to} — &ldquo;Arriving at: {leg.to}&rdquo;
                    </span>
                  </li>
                </ol>
              </div>
            );
          })}
        </div>
      </DetailSection>

      {/* 3. Configuration Reference Guide */}
      <DetailSection
        title="Measurement & Configuration Guide"
        description="How GPS announcement radii are evaluated and propagated to V2 route packages."
        icon={<BookOpen />}
        tone="neutral"
      >
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5">
            <h4 className="font-semibold text-foreground">What this controls</h4>
            <p className="leading-relaxed text-muted-foreground">
              Decides <strong className="text-foreground">when the bus speaker plays</strong> the{" "}
              <strong className="text-foreground">Current</strong>,{" "}
              <strong className="text-foreground">Next</strong>, and{" "}
              <strong className="text-foreground">Arriving</strong> stop announcements. Short city hops use tighter radii; highway stretches use wider distances.
            </p>
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5">
            <h4 className="font-semibold text-foreground">Measurement &amp; sync</h4>
            <p className="leading-relaxed text-muted-foreground">
              Measured in <strong className="text-foreground">meters</strong> using straight-line GPS distance between consecutive stops. Every PAS-enabled V2 route automatically inherits these saved rules on create, edit, and export.
            </p>
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5">
            <h4 className="font-semibold text-foreground">Trigger definitions</h4>
            <p className="leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Current</strong> &amp;{" "}
              <strong className="text-foreground">Arriving</strong> act as geofence radii around the stop pin (<code className="font-mono text-foreground">0</code> = at pin);{" "}
              <strong className="text-foreground">Next</strong> fires after departing the prior stop.
            </p>
          </div>
        </div>
      </DetailSection>
    </div>
  );
}
