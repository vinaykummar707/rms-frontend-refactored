import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { notify } from "@/core/notifications/notificationService";
import {
  GLOBAL_MAINTENANCE_KEY,
  PAGE_MAINTENANCE_TARGETS,
} from "@/core/maintenance/maintenanceRegistry";
import {
  bulkSetPageMaintenance,
  upsertMaintenanceSetting,
} from "@/core/maintenance/maintenanceService";
import {
  GLOBAL_MAINTENANCE_QUERY_KEY,
  MAINTENANCE_QUERY_KEY,
  useMaintenance,
} from "@/core/maintenance/useMaintenance";
import type {
  MaintenancePageKey,
  MaintenanceRecord,
  MaintenanceTargetDefinition,
} from "@/core/maintenance/types";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import {
  CalendarClock,
  CheckCircle2,
  Database,
  Globe,
  LayoutDashboard,
  Pencil,
  Route as RouteIcon,
  Save,
  Settings,
  ShieldAlert,
  Users,
  Volume2,
  Wrench,
} from "lucide-react";

const MAINTENANCE_CATEGORIES: Array<{
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "overview",
    title: "Overview & Portals",
    description: "Dashboards, tenant portals, and standalone customer views.",
    icon: LayoutDashboard,
  },
  {
    id: "operations",
    title: "Operations & Transit",
    description: "Regions, depots, bus registry, stops, routes, and route studio.",
    icon: RouteIcon,
  },
  {
    id: "audio",
    title: "Audio Studio",
    description: "Premade audio library and waypoint stage announcement clips.",
    icon: Volume2,
  },
  {
    id: "administration",
    title: "Administration",
    description: "Staff user account and role provisioning.",
    icon: Users,
  },
  {
    id: "system",
    title: "System & Settings",
    description: "Access registry, font configuration, settings, and utilities.",
    icon: Settings,
  },
];

type PageStatusFilter = "all" | "maintenance" | "live";

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

function fromDatetimeLocalValue(localValue: string): string | null {
  if (!localValue.trim()) return null;
  const date = new Date(localValue);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function MaintenanceControlPanel() {
  const queryClient = useQueryClient();
  const {
    migrated,
    isLoading,
    map,
    globalRecord,
    isGlobalMaintenance,
    activePageCount,
  } = useMaintenance();

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<PageStatusFilter>("all");
  const [confirmGlobalEnableOpen, setConfirmGlobalEnableOpen] = useState(false);

  // Global notice local draft overrides (initialized lazily on edit)
  const [globalDraft, setGlobalDraft] = useState<{
    title: string;
    message: string;
    eta: string;
  } | null>(null);

  // Expanded per-page message editor
  const [editingPageKey, setEditingPageKey] = useState<MaintenancePageKey | null>(
    null
  );
  const [pageDraft, setPageDraft] = useState<{
    title: string;
    message: string;
    eta: string;
  }>({ title: "", message: "", eta: "" });

  const invalidateMaintenance = () => {
    queryClient.invalidateQueries({ queryKey: MAINTENANCE_QUERY_KEY });
    queryClient.invalidateQueries({ queryKey: GLOBAL_MAINTENANCE_QUERY_KEY });
  };

  const upsertMutation = useMutation({
    mutationFn: upsertMaintenanceSetting,
    onSuccess: (saved) => {
      invalidateMaintenance();
      notify.success(
        `${saved.label} maintenance ${saved.is_enabled ? "enabled" : "disabled"}`
      );
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Failed to save maintenance setting";
      notify.error("Maintenance update failed", msg);
    },
  });

  const bulkClearMutation = useMutation({
    mutationFn: () =>
      bulkSetPageMaintenance(
        PAGE_MAINTENANCE_TARGETS.map((t) => t.key),
        false,
        map
      ),
    onSuccess: () => {
      invalidateMaintenance();
      notify.success("All page maintenance locks cleared");
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Failed to clear page maintenance";
      notify.error("Bulk update failed", msg);
    },
  });

  const activeGlobalTitle = globalDraft?.title ?? (globalRecord.title || "");
  const activeGlobalMessage = globalDraft?.message ?? (globalRecord.message || "");
  const activeGlobalEta =
    globalDraft?.eta ?? toDatetimeLocalValue(globalRecord.estimated_end_at);

  const handleToggleGlobal = (nextEnabled: boolean) => {
    if (nextEnabled) {
      setConfirmGlobalEnableOpen(true);
      return;
    }

    upsertMutation.mutate({
      key: GLOBAL_MAINTENANCE_KEY,
      scope: "global",
      label: globalRecord.label || "Entire Application",
      description: globalRecord.description,
      is_enabled: false,
      title: activeGlobalTitle,
      message: activeGlobalMessage,
      estimated_end_at: fromDatetimeLocalValue(activeGlobalEta),
    });
  };

  const handleSaveGlobalNotice = () => {
    upsertMutation.mutate({
      key: GLOBAL_MAINTENANCE_KEY,
      scope: "global",
      label: globalRecord.label || "Entire Application",
      description: globalRecord.description,
      is_enabled: isGlobalMaintenance,
      title: activeGlobalTitle,
      message: activeGlobalMessage,
      estimated_end_at: fromDatetimeLocalValue(activeGlobalEta),
    });
    setGlobalDraft(null);
  };

  const handleTogglePage = (
    target: MaintenanceTargetDefinition,
    record: MaintenanceRecord,
    nextEnabled: boolean
  ) => {
    upsertMutation.mutate({
      key: target.key,
      scope: "page",
      label: target.label,
      description: target.description,
      is_enabled: nextEnabled,
      title: record.title,
      message: record.message,
      estimated_end_at: record.estimated_end_at,
    });
  };

  const handleOpenPageEditor = (
    target: MaintenanceTargetDefinition,
    record: MaintenanceRecord
  ) => {
    if (editingPageKey === target.key) {
      setEditingPageKey(null);
      return;
    }
    setEditingPageKey(target.key);
    setPageDraft({
      title: record.title || "",
      message: record.message || "",
      eta: toDatetimeLocalValue(record.estimated_end_at),
    });
  };

  const handleSavePageNotice = (
    target: MaintenanceTargetDefinition,
    record: MaintenanceRecord
  ) => {
    upsertMutation.mutate(
      {
        key: target.key,
        scope: "page",
        label: target.label,
        description: target.description,
        is_enabled: Boolean(record.is_enabled),
        title: pageDraft.title,
        message: pageDraft.message,
        estimated_end_at: fromDatetimeLocalValue(pageDraft.eta),
      },
      {
        onSuccess: () => {
          setEditingPageKey(null);
        },
      }
    );
  };

  const filteredTargets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return PAGE_MAINTENANCE_TARGETS.filter((target) => {
      const enabled = Boolean(map[target.key]?.is_enabled);
      if (statusFilter === "maintenance" && !enabled) return false;
      if (statusFilter === "live" && enabled) return false;
      if (!q) return true;
      return (
        target.label.toLowerCase().includes(q) ||
        target.key.toLowerCase().includes(q) ||
        target.path.toLowerCase().includes(q) ||
        target.group.toLowerCase().includes(q)
      );
    });
  }, [map, searchTerm, statusFilter]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!migrated && (
        <Alert variant="warning">
          <Database />
          <AlertTitle>Database Migration Required for Maintenance Mode</AlertTitle>
          <AlertDescription>
            Run{" "}
            <code className="rounded bg-surface-sunken px-1 py-0.5 font-mono text-xs text-foreground">
              supabase/migrations/20261204_create_maintenance_settings.sql
            </code>{" "}
            in your Supabase SQL Editor to persist global and per-page maintenance locks.
          </AlertDescription>
        </Alert>
      )}

      {/* 1. Entire Application Maintenance Control */}
      <Card
        variant={isGlobalMaintenance ? "tinted" : "default"}
        className={cn(
          "transition-colors",
          isGlobalMaintenance && "border-warning/50 ring-warning/40"
        )}
      >
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-xl border shadow-2xs [&_svg]:size-4.5",
                  isGlobalMaintenance
                    ? "border-warning/30 bg-warning-subtle text-warning"
                    : "border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground"
                )}
              >
                <Globe />
              </span>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base font-bold">
                    Entire Application Maintenance Mode
                  </CardTitle>
                  <Badge variant={isGlobalMaintenance ? "warning" : "success"}>
                    {isGlobalMaintenance ? "Maintenance Active" : "Platform Live"}
                  </Badge>
                </div>
                <CardDescription>
                  Locks the entire application across every non-master user and standalone editor. Super Admin / Master accounts always bypass.
                </CardDescription>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 self-start rounded-xl border border-border/80 bg-card px-3 py-2 shadow-2xs">
              <span
                className={cn(
                  "text-xs font-semibold select-none",
                  isGlobalMaintenance ? "text-warning" : "text-muted-foreground"
                )}
              >
                {isGlobalMaintenance ? "Enabled" : "Disabled"}
              </span>
              <Switch
                checked={isGlobalMaintenance}
                disabled={!migrated || upsertMutation.isPending}
                aria-label="Toggle Entire Application Maintenance Mode"
                onCheckedChange={handleToggleGlobal}
                className="data-checked:bg-warning"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="global-maint-title">Custom Banner Heading</FieldLabel>
              <Input
                id="global-maint-title"
                value={activeGlobalTitle}
                disabled={!migrated}
                placeholder="Scheduled Platform Maintenance"
                onChange={(e) =>
                  setGlobalDraft({
                    title: e.target.value,
                    message: activeGlobalMessage,
                    eta: activeGlobalEta,
                  })
                }
              />
            </Field>

            <Field>
              <FieldLabel
                htmlFor="global-maint-eta"
                className="flex items-center gap-1.5"
              >
                <CalendarClock className="size-3.5 text-warning" />
                <span>Estimated Restoration (Optional)</span>
              </FieldLabel>
              <Input
                id="global-maint-eta"
                type="datetime-local"
                value={activeGlobalEta}
                disabled={!migrated}
                onChange={(e) =>
                  setGlobalDraft({
                    title: activeGlobalTitle,
                    message: activeGlobalMessage,
                    eta: e.target.value,
                  })
                }
              />
            </Field>
          </div>

          <Field>
            <FieldLabel htmlFor="global-maint-message">
              Operator Notice Message
            </FieldLabel>
            <Textarea
              id="global-maint-message"
              rows={2}
              value={activeGlobalMessage}
              disabled={!migrated}
              placeholder="Navitronix RMS is currently undergoing scheduled system maintenance. Normal portal access will resume shortly."
              onChange={(e) =>
                setGlobalDraft({
                  title: activeGlobalTitle,
                  message: e.target.value,
                  eta: activeGlobalEta,
                })
              }
            />
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <span className="text-xs text-muted-foreground">
              Changes sync live across active sessions via Supabase Realtime.
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!migrated || upsertMutation.isPending}
              onClick={handleSaveGlobalNotice}
            >
              {upsertMutation.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Save data-icon="inline-start" />
              )}
              Save Global Notice
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 2. Per-Page Independent Maintenance Controls */}
      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground shadow-2xs [&_svg]:size-4.5">
                <Wrench />
              </span>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base font-bold">
                    Independent Page &amp; Workspace Locks
                  </CardTitle>
                  <Badge variant="brand" className="tabular-nums">
                    {PAGE_MAINTENANCE_TARGETS.length} Targets
                  </Badge>
                  {activePageCount > 0 && (
                    <Badge variant="warning" className="tabular-nums">
                      {activePageCount} In Maintenance
                    </Badge>
                  )}
                </div>
                <CardDescription>
                  Toggle maintenance mode independently per page or for the standalone V1/V2 Route Studio. Master bypass remains active on all routes.
                </CardDescription>
              </div>
            </div>

            {activePageCount > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!migrated || bulkClearMutation.isPending}
                onClick={() => bulkClearMutation.mutate()}
              >
                {bulkClearMutation.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <CheckCircle2 data-icon="inline-start" />
                )}
                Bring All Pages Live
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div
            className={cn(
              "flex flex-col justify-between gap-3 rounded-xl border p-3.5 shadow-2xs transition-colors lg:flex-row lg:items-center",
              Boolean(searchTerm.trim()) || statusFilter !== "all"
                ? "border-brand-border/80 bg-surface-tinted/45"
                : "border-border bg-card"
            )}
          >
            <SearchInput
              containerClassName="min-w-[220px] max-w-md flex-1"
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Search page name, route path, or group..."
            />

            <ToggleGroup
              variant="outline"
              size="sm"
              value={[statusFilter]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (
                  next === "all" ||
                  next === "maintenance" ||
                  next === "live"
                ) {
                  setStatusFilter(next);
                }
              }}
              aria-label="Filter pages by maintenance state"
            >
              <ToggleGroupItem value="all" className="tabular-nums">
                All ({PAGE_MAINTENANCE_TARGETS.length})
              </ToggleGroupItem>
              <ToggleGroupItem value="maintenance" className="tabular-nums">
                Maintenance ({activePageCount})
              </ToggleGroupItem>
              <ToggleGroupItem value="live" className="tabular-nums">
                Live ({PAGE_MAINTENANCE_TARGETS.length - activePageCount})
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          {filteredTargets.length === 0 ? (
            <EmptyState
              icon={<Wrench />}
              title="No matching pages found"
              description="Adjust your search term or status filter to inspect page maintenance controls."
              action={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchTerm("");
                    setStatusFilter("all");
                  }}
                >
                  Clear Filters
                </Button>
              }
            />
          ) : (
            <div className="space-y-6">
              {MAINTENANCE_CATEGORIES.map((category) => {
                const items = filteredTargets.filter(
                  (t) => t.group === category.id
                );
                if (items.length === 0) return null;

                const CategoryIcon = category.icon;
                const maintCount = items.filter((t) =>
                  Boolean(map[t.key]?.is_enabled)
                ).length;

                return (
                  <section key={category.id} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                      <div className="flex items-center gap-2">
                        <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-subtle-foreground">
                          <CategoryIcon className="size-3.5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-foreground leading-none">
                            {category.title}
                          </h3>
                          <p className="text-xs text-muted-foreground mt-1">
                            {category.description}
                          </p>
                        </div>
                      </div>

                      <Badge
                        variant={maintCount > 0 ? "warning" : "secondary"}
                        className="font-mono tabular-nums"
                      >
                        {maintCount} / {items.length} in maintenance
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {items.map((target) => {
                        const record = map[target.key];
                        const enabled = Boolean(record?.is_enabled);
                        const isEditing = editingPageKey === target.key;

                        return (
                          <div
                            key={target.key}
                            className={cn(
                              "flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors",
                              enabled
                                ? "border-warning/50 bg-warning-subtle/35"
                                : "border-border bg-card hover:border-brand-border/40"
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-semibold text-foreground">
                                    {target.label}
                                  </span>
                                  <Badge variant={enabled ? "warning" : "success"}>
                                    {enabled ? "Maintenance" : "Live"}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground leading-snug">
                                  {target.description}
                                </p>
                                <code className="inline-block rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                                  {target.path}
                                </code>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant={isEditing ? "secondary" : "neutral"}
                                  size="icon-xs"
                                  disabled={!migrated}
                                  onClick={() => handleOpenPageEditor(target, record)}
                                  aria-label={`Customize notice for ${target.label}`}
                                  title="Customize maintenance message & ETA"
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Switch
                                  checked={enabled}
                                  disabled={!migrated || upsertMutation.isPending}
                                  aria-label={`Toggle maintenance mode for ${target.label}`}
                                  onCheckedChange={(checked) =>
                                    handleTogglePage(target, record, checked)
                                  }
                                  className="data-checked:bg-warning"
                                />
                              </div>
                            </div>

                            {isEditing && (
                              <div className="space-y-2.5 border-t border-border/60 pt-3">
                                <Field>
                                  <FieldLabel htmlFor={`page-title-${target.key}`}>
                                    Custom Heading
                                  </FieldLabel>
                                  <Input
                                    id={`page-title-${target.key}`}
                                    value={pageDraft.title}
                                    placeholder={`${target.label} is Temporarily Under Maintenance`}
                                    onChange={(e) =>
                                      setPageDraft((prev) => ({
                                        ...prev,
                                        title: e.target.value,
                                      }))
                                    }
                                  />
                                </Field>
                                <Field>
                                  <FieldLabel htmlFor={`page-msg-${target.key}`}>
                                    Custom Notice Message
                                  </FieldLabel>
                                  <Textarea
                                    id={`page-msg-${target.key}`}
                                    rows={2}
                                    value={pageDraft.message}
                                    placeholder={`The ${target.label} module is temporarily paused while updates are applied.`}
                                    onChange={(e) =>
                                      setPageDraft((prev) => ({
                                        ...prev,
                                        message: e.target.value,
                                      }))
                                    }
                                  />
                                </Field>
                                <Field>
                                  <FieldLabel htmlFor={`page-eta-${target.key}`}>
                                    Estimated End Time (Optional)
                                  </FieldLabel>
                                  <Input
                                    id={`page-eta-${target.key}`}
                                    type="datetime-local"
                                    value={pageDraft.eta}
                                    onChange={(e) =>
                                      setPageDraft((prev) => ({
                                        ...prev,
                                        eta: e.target.value,
                                      }))
                                    }
                                  />
                                </Field>
                                <div className="flex items-center justify-end gap-2">
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="xs"
                                    onClick={() => setEditingPageKey(null)}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    type="button"
                                    size="xs"
                                    disabled={upsertMutation.isPending}
                                    onClick={() => handleSavePageNotice(target, record)}
                                  >
                                    <Save data-icon="inline-start" />
                                    Save Notice
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmAlertDialog
        open={confirmGlobalEnableOpen}
        onOpenChange={setConfirmGlobalEnableOpen}
        tone="warning"
        icon={<ShieldAlert className="size-5" />}
        title="Enable Entire Application Maintenance?"
        description="All non-master users across every organization and route will immediately be blocked with the Global Maintenance screen. Only Master / Super Admin accounts will retain full access."
        confirmLabel="Enable Global Maintenance"
        loading={upsertMutation.isPending}
        onConfirm={() => {
          upsertMutation.mutate(
            {
              key: GLOBAL_MAINTENANCE_KEY,
              scope: "global",
              label: globalRecord.label || "Entire Application",
              description: globalRecord.description,
              is_enabled: true,
              title: activeGlobalTitle,
              message: activeGlobalMessage,
              estimated_end_at: fromDatetimeLocalValue(activeGlobalEta),
            },
            {
              onSuccess: () => setConfirmGlobalEnableOpen(false),
            }
          );
        }}
      />
    </div>
  );
}

export default MaintenanceControlPanel;
