import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, RotateCcw, Save, Volume2 } from "lucide-react";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

const FIELD_KEYS = ["current_m", "next_m", "arriving_m"] as const;
type TriggerField = (typeof FIELD_KEYS)[number];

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

  return (
    <Card className="bg-background">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Volume2 className="size-4 text-brand-text" />
              <span>Global PAS Announcement Distance Rules</span>
              <Badge variant="brand">Master Setting</Badge>
            </CardTitle>
            <CardDescription>
              Configure inter-stop distance ranges (in meters) for playing Current, Next, and Arriving stop announcements across all PAS-enabled organizations and V2 route exports.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="neutral"
              size="sm"
              disabled={isLoading || saveMutation.isPending}
              onClick={resetToDefaults}
            >
              <RotateCcw className="size-3.5" data-icon="inline-start" />
              <span>Reset Defaults</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!isDirty || !migrated || saveMutation.isPending}
              onClick={() => saveMutation.mutate(activeConfig)}
            >
              {saveMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Save className="size-3.5" data-icon="inline-start" />
              )}
              <span>{saveMutation.isPending ? "Saving..." : "Save Rules"}</span>
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {!isLoading && !migrated && (
          <Alert variant="warning">
            <Database className="size-4" />
            <AlertTitle>Database Migration Required</AlertTitle>
            <AlertDescription>
              Run{" "}
              <code className="px-1 py-0.5 rounded bg-muted font-mono text-xs text-foreground">
                supabase/migrations/20261215_pas_announcement_distances.sql
              </code>{" "}
              in Supabase to persist global PAS announcement distance rules and V2 route storage.
            </AlertDescription>
          </Alert>
        )}

        {isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-lg border border-border bg-surface-tinted p-3.5 space-y-1.5 text-xs">
                <h4 className="font-semibold text-foreground">What this feature is</h4>
                <p className="text-muted-foreground leading-relaxed">
                  These rules decide <strong className="text-foreground">when the bus speaker plays</strong>{" "}
                  the <strong className="text-foreground">Current Stop</strong>,{" "}
                  <strong className="text-foreground">Next Stop</strong>, and{" "}
                  <strong className="text-foreground">Arriving Stop</strong> announcements during a trip.
                  Short hops between stops use smaller distances, and longer highway stretches use larger distances.
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface-tinted p-3.5 space-y-1.5 text-xs">
                <h4 className="font-semibold text-foreground">How distances are measured &amp; applied</h4>
                <ul className="list-disc pl-4 space-y-1 text-muted-foreground leading-relaxed">
                  <li>
                    Distances are measured in <strong className="text-foreground">meters</strong> using the
                    straight-line GPS distance between two stops.
                  </li>
                  <li>
                    <strong className="text-foreground">Current &amp; Arriving</strong> work as a circle (radius)
                    around the stop pin; <strong className="text-foreground">Next</strong> triggers after the bus
                    moves away from the previous stop.
                  </li>
                  <li>
                    Every V2 route you create, edit, or export (when PAS is enabled) automatically gets these saved rules.
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-border bg-surface-tinted p-3.5 space-y-1.5 text-xs">
                <h4 className="font-semibold text-foreground">How to configure</h4>
                <ul className="list-disc pl-4 space-y-1 text-muted-foreground leading-relaxed">
                  <li>
                    <strong className="text-foreground">Current Stop (m):</strong> How close to the stop to play
                    &ldquo;Current stop&rdquo; (<code className="font-mono text-foreground">0</code> = right at the stop).
                  </li>
                  <li>
                    <strong className="text-foreground">Next Stop (m):</strong> How many meters after leaving a stop
                    to announce the next stop (e.g. <code className="font-mono text-foreground">100</code> m).
                  </li>
                  <li>
                    <strong className="text-foreground">Arriving Stop (m):</strong> How many meters before the next stop
                    to play &ldquo;Arriving at&rdquo; (e.g. <code className="font-mono text-foreground">150</code> m).
                  </li>
                  <li>
                    Edit the numbers and click <strong className="text-foreground">Save Rules</strong>.
                  </li>
                </ul>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface-sunken p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-foreground">
                    Live Example Route: Main Terminal &rarr; City Market &rarr; Railway Junction &rarr; Highway Toll Plaza
                  </h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Updates live as you edit the table below so you can see exactly when announcements play on each stretch.
                  </p>
                </div>
                <Badge variant="outline" className="text-[11px]">
                  Live Preview
                </Badge>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {EXAMPLE_ROUTE_LEGS.map((leg, index) => {
                  const rule = resolvePasBucketForLegMeters(activeConfig, leg.distanceM);
                  const currentText =
                    rule.current_m === 0
                      ? `Right at ${leg.from} (0 m)`
                      : `Within ${rule.current_m} m of ${leg.from}`;
                  return (
                    <div
                      key={leg.id}
                      className="rounded-lg border border-border bg-card p-3 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <span className="font-semibold text-foreground truncate">
                          Leg {index + 1}: {leg.from} &rarr; {leg.to}
                        </span>
                        <Badge variant="secondary" className="shrink-0 font-mono text-[11px] tabular-nums">
                          {leg.distanceLabel} ({rule.label})
                        </Badge>
                      </div>

                      <ol className="space-y-1.5 text-[11px] text-muted-foreground">
                        <li className="flex items-start gap-2">
                          <Badge variant="success" className="mt-0.5 shrink-0 text-[10px]">
                            Current
                          </Badge>
                          <span>
                            <strong className="text-foreground">{currentText}</strong>, plays{" "}
                            <span className="italic">&ldquo;Current stop: {leg.from}&rdquo;</span>.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <Badge variant="info" className="mt-0.5 shrink-0 text-[10px]">
                            Next
                          </Badge>
                          <span>
                            After driving <strong className="text-foreground">{rule.next_m} m</strong> past{" "}
                            {leg.from}, plays <span className="italic">&ldquo;Next stop: {leg.to}&rdquo;</span>.
                          </span>
                        </li>
                        <li className="flex items-start gap-2">
                          <Badge variant="warning" className="mt-0.5 shrink-0 text-[10px]">
                            Arriving
                          </Badge>
                          <span>
                            At <strong className="text-foreground">{rule.arriving_m} m</strong> before{" "}
                            {leg.to}, plays <span className="italic">&ldquo;Arriving at: {leg.to}&rdquo;</span>.
                          </span>
                        </li>
                      </ol>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface-tinted text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider">
                      Stop-to-Stop Distance
                    </th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider">
                      Current Stop (m)
                      <span className="block text-[10px] font-normal normal-case text-muted-foreground">
                        0 = exact stop location
                      </span>
                    </th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider">
                      Next Stop (m)
                      <span className="block text-[10px] font-normal normal-case text-muted-foreground">
                        After leaving previous stop
                      </span>
                    </th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider">
                      Arriving Stop (m)
                      <span className="block text-[10px] font-normal normal-case text-muted-foreground">
                        Before reaching next stop
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {activeConfig.buckets.map((bucket) => (
                    <tr key={bucket.id} className="hover:bg-surface-hover/50 transition-colors">
                      <td className="px-4 py-3 font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-mono text-xs tabular-nums">
                            {bucket.label}
                          </Badge>
                          <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                            ({bucket.min_distance_m}–{bucket.max_distance_m ?? "∞"} m)
                          </span>
                        </div>
                      </td>
                      {FIELD_KEYS.map((field) => (
                        <td key={field} className="px-4 py-2.5">
                          <Input
                            type="number"
                            min={0}
                            step={10}
                            disabled={!migrated || saveMutation.isPending}
                            aria-label={`${bucket.label} ${field}`}
                            value={bucket[field]}
                            onChange={(e) => updateBucketField(bucket.id, field, e.target.value)}
                            className="h-8 w-28 font-mono text-xs tabular-nums"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
