import { useCallback, useMemo, useState } from "react";
import { cn } from "cn";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
import {
  CompactMetricStrip,
  DetailMetricGrid,
  DetailSection,
  DetailWorkspacePanel,
  MasterDetailLayout,
  MasterListItem,
  MasterListPanel,
  useMasterDetailState,
} from "@/components/master-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PERMISSIONS } from "@/core/access/registry";
import { useAccess } from "@/core/access/useAccess";
import { notify } from "@/core/notifications/notificationService";
import { fontSettingsCrud } from "@/features/fontSettings/api/fontSettingsCrud";
import {
  FONT_ZONE_META,
  parseFontConfigStructure,
} from "@/features/fontSettings/schemas/fontConfig.schema";
import {
  type ITextConfig,
  type ITextConfigCreate,
  texts,
} from "@/shared/types/textConfig";
import { formatDate, sortByLatestCreated } from "@/shared/utils/dateUtils";
import {
  AlignLeft,
  ArrowDownToLine,
  ArrowUpToLine,
  Calendar,
  Hash,
  Languages,
  Layers,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Type,
} from "lucide-react";
import { FontConfigFormPanel } from "./components/FontConfigFormPanel";

const ZONE_CARD_TONE: Record<
  "brand" | "destructive" | "secondary" | "warning" | "info",
  { header: string; icon: string }
> = {
  brand: {
    header: "bg-linear-to-r from-brand-subtle/60 via-surface-tinted/35 to-card",
    icon: "border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground",
  },
  info: {
    header: "bg-linear-to-r from-info-subtle/60 via-info-subtle/20 to-card",
    icon: "border-info/35 bg-info-subtle text-info-subtle-foreground",
  },
  warning: {
    header: "bg-linear-to-r from-warning-subtle/60 via-warning-subtle/20 to-card",
    icon: "border-warning/35 bg-warning-subtle text-warning-subtle-foreground",
  },
  destructive: {
    header:
      "bg-linear-to-r from-destructive-subtle/60 via-destructive-subtle/20 to-card",
    icon: "border-destructive/35 bg-destructive-subtle text-destructive-subtle-foreground",
  },
  secondary: {
    header: "bg-linear-to-r from-success-subtle/55 via-success-subtle/15 to-card",
    icon: "border-success/35 bg-success-subtle text-success-subtle-foreground",
  },
};

const ZONE_ICONS: Record<
  (typeof texts)[number],
  React.ComponentType<{ className?: string }>
> = {
  sideText: PanelLeft,
  text: AlignLeft,
  upperHalfText: ArrowUpToLine,
  lowerHalfText: ArrowDownToLine,
  routeNumber1: Hash,
  routeNumber2: Hash,
};

export function FontConfigurationPage() {
  const { can, isSuperAdmin } = useAccess();
  const canManageFonts = isSuperAdmin || can(PERMISSIONS.FONTS_MANAGE);

  const { data, isLoading, isError, error, isFetching, refetch } =
    fontSettingsCrud.useList({
      orderBy: { column: "created_at", ascending: false },
      skip: !canManageFonts,
    });

  const createMutation = fontSettingsCrud.useCreate();
  const updateMutation = fontSettingsCrud.useUpdate();
  const deleteMutation = fontSettingsCrud.useDelete();

  const [searchQuery, setSearchQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ITextConfig | null>(null);

  const configs = useMemo<ITextConfig[]>(() => {
    const rawItems = (data?.data as ITextConfig[] | undefined) ?? [];
    const normalized = rawItems.map((item) => ({
      ...item,
      config: parseFontConfigStructure(
        typeof item.config === "string" ||
          (item.config && typeof item.config === "object")
          ? item.config
          : undefined
      ),
    }));
    return sortByLatestCreated(normalized);
  }, [data]);

  const filteredConfigs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return configs;
    return configs.filter((item) => {
      if (
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
      ) {
        return true;
      }
      const parsed = parseFontConfigStructure(
        typeof item.config === "string" ||
          (item.config && typeof item.config === "object")
          ? item.config
          : undefined
      );
      return texts.some((zoneKey) => {
        const z = parsed[zoneKey];
        return (
          z.fontHeight.toLowerCase().includes(q) ||
          z.fontFamily8.toLowerCase().includes(q) ||
          z.fontFamily16.toLowerCase().includes(q) ||
          z.fontFamily32.toLowerCase().includes(q)
        );
      });
    });
  }, [configs, searchQuery]);

  const getId = useCallback((item: ITextConfig) => item.id, []);
  const workspace = useMasterDetailState({
    items: filteredConfigs,
    getId,
  });

  const selectedConfig = workspace.selectedItem;

  const stats = useMemo(() => {
    let customOverrideCount = 0;
    const heightsSet = new Set<string>();

    for (const item of configs) {
      const parsed = parseFontConfigStructure(
        typeof item.config === "string" ||
          (item.config && typeof item.config === "object")
          ? item.config
          : undefined
      );
      let hasCustomFamily = false;
      for (const zoneKey of texts) {
        const z = parsed[zoneKey];
        if (
          (z.fontFamily8 && z.fontFamily8.toLowerCase() !== "arial") ||
          (z.fontFamily16 && z.fontFamily16.toLowerCase() !== "arial") ||
          (z.fontFamily32 && z.fontFamily32.toLowerCase() !== "arial")
        ) {
          hasCustomFamily = true;
        }
        z.fontHeight
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean)
          .forEach((h) => heightsSet.add(h));
      }
      if (hasCustomFamily) customOverrideCount += 1;
    }

    return {
      totalLanguages: configs.length,
      customOverrides: customOverrideCount,
      uniqueHeights: heightsSet.size,
      totalZones: texts.length,
    };
  }, [configs]);

  const handleRefresh = async () => {
    const result = await refetch();
    if (result.isError) {
      notify.error("Failed to refresh font configurations");
    } else {
      notify.success("Font configurations refreshed");
    }
  };

  const handleSubmitConfig = async (
    payload: ITextConfigCreate,
    editId?: string
  ) => {
    try {
      if (editId) {
        const updated = await updateMutation.mutateAsync({
          id: editId,
          payload: { id: editId, ...payload },
        });
        notify.success(`Updated font configuration for "${updated.name}"`);
        workspace.completeSave(updated.id);
      } else {
        const created = await createMutation.mutateAsync(payload);
        notify.success(`Created font configuration for "${created.name}"`);
        workspace.completeSave(created.id);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to save font configuration";
      notify.error(msg);
      throw err;
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const deletedId = deleteTarget.id;
    const deletedName = deleteTarget.name;
    try {
      await deleteMutation.mutateAsync(deletedId);
      if (workspace.selectedId === deletedId) {
        workspace.setSelectedId(null);
      }
      setDeleteTarget(null);
      notify.success(`Deleted font configuration "${deletedName}"`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to delete font configuration";
      notify.error(msg);
    }
  };

  if (!canManageFonts) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <AccessRestrictedState description="You do not have permission to view or manage global font configurations." />
      </div>
    );
  }

  const parsedSelected = selectedConfig
    ? parseFontConfigStructure(
        typeof selectedConfig.config === "string" ||
          (selectedConfig.config && typeof selectedConfig.config === "object")
          ? selectedConfig.config
          : undefined
      )
    : null;

  const masterPanel = (
    <MasterListPanel
      title="Font Settings"
      icon={<Type />}
      count={filteredConfigs.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search language, code, height, or family..."
      summary={
        <CompactMetricStrip
          items={[
            { label: "Languages", value: stats.totalLanguages, tone: "brand" },
            { label: "Overrides", value: stats.customOverrides, tone: "info" },
            { label: "Heights", value: stats.uniqueHeights, tone: "success" },
          ]}
        />
      }
      headerActions={
        <>
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            disabled={isFetching}
            onClick={handleRefresh}
            aria-label="Refresh font configurations"
            title="Refresh"
          >
            <RefreshCw className={cn(isFetching && "animate-spin")} />
          </Button>
          <Button type="button" size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Add
          </Button>
        </>
      }
      isLoading={isLoading}
      isError={isError}
      errorTitle="Failed to load font configurations"
      errorDescription={
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while fetching font settings."
      }
      onRetry={() => refetch()}
      isEmpty={filteredConfigs.length === 0}
      emptyIcon={<Languages className="size-5 text-muted-foreground" />}
      emptyTitle="No font configurations found"
      emptyDescription={
        searchQuery.trim()
          ? `No font settings match "${searchQuery}".`
          : "Create a language font profile to define LED height presets and font families."
      }
      emptyAction={
        searchQuery.trim() ? (
          <Button variant="neutral" size="sm" onClick={() => setSearchQuery("")}>
            Clear Search
          </Button>
        ) : (
          <Button size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Add Language Setting
          </Button>
        )
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {filteredConfigs.map((item) => {
        const parsed = parseFontConfigStructure(
          typeof item.config === "string" ||
            (item.config && typeof item.config === "object")
            ? item.config
            : undefined
        );
        const configuredZones = texts.filter((k) => {
          const z = parsed[k];
          return Boolean(
            z.fontHeight || z.fontFamily8 || z.fontFamily16 || z.fontFamily32
          );
        }).length;

        return (
          <MasterListItem
            key={item.id}
            selected={workspace.mode !== "create" && workspace.selectedId === item.id}
            onSelect={() => workspace.selectItem(item.id)}
            leading={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle font-mono text-xs font-bold uppercase text-brand-subtle-foreground">
                {item.code.slice(0, 3)}
              </span>
            }
            title={<span className="capitalize">{item.name}</span>}
            subtitle={`Updated ${formatDate(item.updated_at || item.created_at)}`}
            trailing={
              <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                {configuredZones}/{texts.length}
              </Badge>
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel =
    workspace.mode === "create" || workspace.mode === "edit" ? (
      <FontConfigFormPanel
        initialData={workspace.mode === "edit" ? selectedConfig : null}
        existingConfigs={configs}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        onCancel={workspace.cancelForm}
        onDirtyChange={workspace.setIsDirty}
        onSubmitConfig={handleSubmitConfig}
      />
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!selectedConfig || !parsedSelected}
        emptyIcon={<Languages className="size-5 text-muted-foreground" />}
        emptyTitle="Select a language configuration"
        emptyDescription="Choose a language profile from the left list to inspect its 6 LED display zones and font height tiers."
        emptyAction={
          <Button size="sm" onClick={workspace.startCreate}>
            <Plus data-icon="inline-start" />
            Add Language Setting
          </Button>
        }
        icon={<Languages />}
        title={
          selectedConfig ? (
            <span className="capitalize">{selectedConfig.name}</span>
          ) : undefined
        }
        subtitle={
          selectedConfig
            ? `Created ${formatDate(selectedConfig.created_at)}${
                selectedConfig.updated_at
                  ? ` · Updated ${formatDate(selectedConfig.updated_at)}`
                  : ""
              }`
            : undefined
        }
        badges={
          selectedConfig && (
            <Badge variant="brand" className="font-mono uppercase">
              {selectedConfig.code}
            </Badge>
          )
        }
        actions={
          selectedConfig && (
            <>
              <Button
                variant="neutral"
                size="sm"
                onClick={() => workspace.startEdit(selectedConfig.id)}
              >
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeleteTarget(selectedConfig)}
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </>
          )
        }
      >
        {selectedConfig && parsedSelected && (() => {
          const configuredZoneCount = texts.filter((k) => {
            const z = parsedSelected[k];
            return Boolean(
              z.fontHeight || z.fontFamily8 || z.fontFamily16 || z.fontFamily32
            );
          }).length;
          const uniquePresetHeights = new Set(
            texts.flatMap((k) =>
              parsedSelected[k].fontHeight
                .split(",")
                .map((h) => h.trim())
                .filter(Boolean)
            )
          ).size;

          return (
            <>
              <DetailMetricGrid
                items={[
                  {
                    label: "Language Code",
                    value: (
                      <span className="font-mono uppercase">
                        {selectedConfig.code}
                      </span>
                    ),
                    caption: selectedConfig.name,
                    icon: <Languages />,
                    tone: "brand",
                  },
                  {
                    label: "Configured Zones",
                    value: `${configuredZoneCount} / ${texts.length}`,
                    caption:
                      configuredZoneCount === texts.length
                        ? "All display zones customized"
                        : "Remaining use fallback",
                    icon: <Layers />,
                    tone: configuredZoneCount === texts.length ? "success" : "info",
                  },
                  {
                    label: "Height Presets",
                    value: uniquePresetHeights,
                    caption: "Unique pixel tiers",
                    icon: <Type />,
                    tone: "warning",
                  },
                  {
                    label: "Last Updated",
                    value: formatDate(
                      selectedConfig.updated_at || selectedConfig.created_at
                    ),
                    caption: `Created ${formatDate(selectedConfig.created_at)}`,
                    icon: <Calendar />,
                    tone: "neutral",
                  },
                ]}
              />

              <DetailSection
                title="LED Display Zone Specifications"
                description="Height presets and height-tiered font families applied during bitmap generation."
                icon={<Layers />}
                tone="brand"
              >
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {texts.map((zoneKey) => {
                    const meta = FONT_ZONE_META[zoneKey];
                    const zoneProps = parsedSelected[zoneKey];
                    const ZoneIcon = ZONE_ICONS[zoneKey];
                    const zoneTone = ZONE_CARD_TONE[meta.badgeVariant];
                    const rows = [
                      { label: "Font Height", value: zoneProps.fontHeight },
                      { label: "Family (≤8px)", value: zoneProps.fontFamily8 },
                      { label: "Family (9–16px)", value: zoneProps.fontFamily16 },
                      { label: "Family (>16px)", value: zoneProps.fontFamily32 },
                    ];
                    const hasAnyCustom = rows.some((r) => Boolean(r.value));

                    return (
                      <Card
                        key={zoneKey}
                        className="gap-0 overflow-hidden border border-border/90 bg-card py-0 shadow-surface ring-0 transition-colors hover:border-brand-border/70"
                      >
                        <CardHeader
                          className={cn(
                            "border-b border-border/80 px-3.5 py-3",
                            zoneTone.header
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={cn(
                                  "flex size-8 shrink-0 items-center justify-center rounded-lg border shadow-2xs",
                                  zoneTone.icon
                                )}
                              >
                                <ZoneIcon className="size-4" />
                              </span>
                              <div className="min-w-0">
                                <CardTitle className="truncate text-sm font-semibold text-foreground">
                                  {meta.label}
                                </CardTitle>
                                <p className="truncate font-mono text-[10px] text-muted-foreground">
                                  {meta.shortLabel}
                                </p>
                              </div>
                            </div>
                            <Badge
                              variant={hasAnyCustom ? meta.badgeVariant : "secondary"}
                              className="shrink-0 text-[10px]"
                            >
                              {hasAnyCustom ? "Custom" : "Default"}
                            </Badge>
                          </div>
                        </CardHeader>

                        <CardContent className="divide-y divide-border/60 px-3.5 py-1.5 text-xs">
                          {rows.map((row) => (
                            <div
                              key={row.label}
                              className="flex items-center justify-between gap-2 py-2"
                            >
                              <span className="text-muted-foreground">
                                {row.label}
                              </span>
                              {row.value ? (
                                <span
                                  className="max-w-[58%] truncate rounded-md border border-border/80 bg-surface-sunken px-2 py-0.5 text-right font-mono text-[11px] font-semibold text-foreground"
                                  title={row.value}
                                >
                                  {row.value}
                                </span>
                              ) : (
                                <span className="text-[11px] italic text-muted-foreground/70">
                                  Fallback
                                </span>
                              )}
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </DetailSection>
            </>
          );
        })()}
      </DetailWorkspacePanel>
    );

  return (
    <>
      <MasterDetailLayout
        master={masterPanel}
        detail={detailPanel}
        unsavedDialogOpen={workspace.showUnsavedDialog}
        onConfirmDiscard={workspace.confirmDiscard}
        onDismissUnsaved={workspace.dismissUnsavedDialog}
      />

      <ConfirmAlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next && !deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
        title="Delete font configuration"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}" (${deleteTarget.code})? Displays using this language will revert to default fallback fonts.`
            : ""
        }
        confirmLabel="Delete"
        tone="destructive"
        loading={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}

export default FontConfigurationPage;
