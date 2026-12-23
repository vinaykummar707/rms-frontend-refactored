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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { DetailSection } from "@/components/master-detail";
import {
  Bus,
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
    title: "Overview & Analytics",
    description: "Executive dashboards and fleet telemetry overview.",
    icon: LayoutDashboard,
  },
  {
    id: "routes",
    title: "Transit & Routes",
    description: "Routes, regular routes, route assignments, regions, depots, and route studio.",
    icon: RouteIcon,
  },
  {
    id: "pas",
    title: "PAS & Audio",
    description: "Bus stops, premade audio library, stage audios, and bus kiosk simulator.",
    icon: Volume2,
  },
  {
    id: "fleet",
    title: "Bus Fleet",
    description: "Bus registry, Wi-Fi/camera IP configurations, and live telemetry.",
    icon: Bus,
  },
  {
    id: "administration",
    title: "Administration",
    description: "Organizations, regular customers, and staff user provisioning.",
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
      <div className="flex flex-col gap-5">
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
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
      <DetailSection
        title="Entire Application Maintenance Mode"
        description="Locks the entire application for all non-master users and standalone editors. Master accounts always bypass."
        icon={<Globe />}
        tone={isGlobalMaintenance ? "warning" : "brand"}
        actions={
          <div className="flex items-center gap-2.5">
            <Badge variant={isGlobalMaintenance ? "warning" : "success"}>
              {isGlobalMaintenance ? "Maintenance Active" : "Platform Live"}
            </Badge>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1">
              <span
                className={cn(
                  "text-xs font-semibold select-none",
                  isGlobalMaintenance ? "text-warning" : "text-muted-foreground"
                )}
              >
                {isGlobalMaintenance ? "Enabled" : "Disabled"}
              </span>
              <Switch
                size="sm"
                tone="warning"
                checked={isGlobalMaintenance}
                disabled={!migrated || upsertMutation.isPending}
                aria-label="Toggle Entire Application Maintenance Mode"
                onCheckedChange={handleToggleGlobal}
              />
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <FieldGroup>
            <div className="grid grid-cols-2 gap-4">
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
          </FieldGroup>

          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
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
        </div>
      </DetailSection>

      {/* 2. Per-Page Filter & Bulk Controls */}
      <DetailSection
        title="Independent Page & Workspace Locks"
        description="Toggle maintenance mode per page or for the standalone V1/V2 Route Studio."
        icon={<Wrench />}
        tone="neutral"
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="font-mono tabular-nums">
              {activePageCount} / {PAGE_MAINTENANCE_TARGETS.length} locked
            </Badge>
            {activePageCount > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={!migrated || bulkClearMutation.isPending}
                onClick={() => bulkClearMutation.mutate()}
              >
                {bulkClearMutation.isPending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <CheckCircle2 data-icon="inline-start" />
                )}
                Bring All Live
              </Button>
            )}
          </div>
        }
      >
        <div className="flex items-center justify-between gap-3">
          <SearchInput
            containerClassName="max-w-md flex-1"
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search page name, route path, or group..."
          />

          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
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
      </DetailSection>

      {/* 3. Per-Category Page Lock Sections (Matching Role / Feature Tabs) */}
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
        MAINTENANCE_CATEGORIES.map((category) => {
          const items = filteredTargets.filter((t) => t.group === category.id);
          if (items.length === 0) return null;

          const CategoryIcon = category.icon;
          const maintCount = items.filter((t) =>
            Boolean(map[t.key]?.is_enabled)
          ).length;

          return (
            <DetailSection
              key={category.id}
              title={category.title}
              description={category.description}
              icon={<CategoryIcon />}
              tone={maintCount > 0 ? "warning" : "neutral"}
              actions={
                <Badge
                  variant={maintCount > 0 ? "warning" : "secondary"}
                  className="font-mono tabular-nums"
                >
                  {maintCount} / {items.length} in maintenance
                </Badge>
              }
            >
              <div className="grid grid-cols-2 gap-3">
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
                          ? "border-warning/50 bg-warning-subtle"
                          : "border-border bg-card hover:border-brand-border/60"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-foreground">
                              {target.label}
                            </span>
                            <Badge variant={enabled ? "warning" : "success"}>
                              {enabled ? "Maintenance" : "Live"}
                            </Badge>
                          </div>
                          <p className="text-xs leading-snug text-muted-foreground">
                            {target.description}
                          </p>
                          <code className="w-fit rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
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
                            <Pencil />
                          </Button>
                          <Switch
                            tone="warning"
                            checked={enabled}
                            disabled={!migrated || upsertMutation.isPending}
                            aria-label={`Toggle maintenance mode for ${target.label}`}
                            onCheckedChange={(checked) =>
                              handleTogglePage(target, record, checked)
                            }
                          />
                        </div>
                      </div>

                      {isEditing && (
                        <div className="flex flex-col gap-2.5 border-t border-border pt-3">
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
            </DetailSection>
          );
        })
      )}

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
