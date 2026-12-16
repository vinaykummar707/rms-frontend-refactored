import { useMemo, useState } from "react";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import {
  PageContainer,
  PageHeader,
  StatCard,
} from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import {
  AccessRestrictedState,
  ErrorState,
} from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PERMISSIONS } from "@/core/access/registry";
import { useAccess } from "@/core/access/useAccess";
import { notify } from "@/core/notifications/notificationService";
import { fontSettingsCrud } from "@/features/fontSettings/api/fontSettingsCrud";
import { parseFontConfigStructure } from "@/features/fontSettings/schemas/fontConfig.schema";
import {
  type ITextConfig,
  type ITextConfigCreate,
  texts,
} from "@/shared/types/textConfig";
import { sortByLatestCreated } from "@/shared/utils/dateUtils";
import {
  Languages,
  Layers,
  LayoutGrid,
  Plus,
  RefreshCw,
  Ruler,
  SlidersHorizontal,
  Table2,
  Type,
} from "lucide-react";
import { FontConfigDetailsDialog } from "./components/FontConfigDetailsDialog";
import { FontConfigDialog } from "./components/FontConfigDialog";
import { FontSettingsCardGrid } from "./components/FontSettingsCardGrid";
import { FontSettingsTable } from "./components/FontSettingsTable";

type ViewMode = "table" | "cards";

export function FontConfigurationPage() {
  const { can, isSuperAdmin } = useAccess();
  const canManageFonts = isSuperAdmin || can(PERMISSIONS.FONTS_MANAGE);

  const {
    data,
    isLoading,
    isError,
    error,
    isFetching,
    refetch,
  } = fontSettingsCrud.useList({
    orderBy: { column: "created_at", ascending: false },
    skip: !canManageFonts,
  });

  const createMutation = fontSettingsCrud.useCreate();
  const updateMutation = fontSettingsCrud.useUpdate();
  const deleteMutation = fontSettingsCrud.useDelete();

  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editData, setEditData] = useState<ITextConfig | null>(null);
  const [inspectTarget, setInspectTarget] = useState<ITextConfig | null>(null);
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

  const handleOpenCreate = () => {
    setEditData(null);
    setDialogOpen(true);
  };

  const handleOpenEdit = (config: ITextConfig) => {
    setEditData(config);
    setDialogOpen(true);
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
      } else {
        const created = await createMutation.mutateAsync(payload);
        notify.success(`Created font configuration for "${created.name}"`);
      }
      setDialogOpen(false);
      setEditData(null);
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
      if (inspectTarget?.id === deletedId) {
        setInspectTarget(null);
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
      <PageContainer>
        <AccessRestrictedState description="You do not have permission to view or manage global font configurations." />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Font Configuration"
        description="Manage global language font height presets and height-tiered LED signboard font families."
        icon={<Type />}
        count={configs.length}
        badge={
          <Badge variant="outline" className="font-medium">
            Super Admin
          </Badge>
        }
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isFetching}
              onClick={handleRefresh}
            >
              <RefreshCw
                aria-hidden="true"
                data-icon="inline-start"
                className={isFetching ? "animate-spin" : undefined}
              />
              Refresh
            </Button>
            <Button type="button" size="sm" onClick={handleOpenCreate}>
              <Plus aria-hidden="true" data-icon="inline-start" />
              Add Language Setting
            </Button>
          </>
        }
      />

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Configured Languages"
          value={stats.totalLanguages}
          description="Active font setting profiles"
          icon={<Languages />}
          featured
        />
        <StatCard
          label="Custom Family Overrides"
          value={stats.customOverrides}
          description="Non-default script font mappings"
          icon={<SlidersHorizontal />}
          tone="info"
        />
        <StatCard
          label="Distinct Height Presets"
          value={stats.uniqueHeights}
          description="Pixel tiers across languages"
          icon={<Ruler />}
          tone="success"
        />
        <StatCard
          label="LED Display Zones"
          value={stats.totalZones}
          description="Text, Side, Upper, Lower, Routes"
          icon={<Layers />}
          tone="muted"
        />
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs sm:flex-row sm:items-center">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search language, code, height, or font family..."
          className="w-full sm:max-w-md"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            Showing {filteredConfigs.length} of {configs.length}
          </span>

          <ToggleGroup
            value={[viewMode]}
            onValueChange={(next) => {
              const mode = next[0] as ViewMode | undefined;
              if (mode) setViewMode(mode);
            }}
            variant="outline"
            size="sm"
            spacing={0}
            aria-label="Font configuration layout mode"
          >
            <ToggleGroupItem value="table" aria-label="Table view" className="gap-1.5 px-2.5">
              <Table2 className="size-3.5" />
              Table
            </ToggleGroupItem>
            <ToggleGroupItem value="cards" aria-label="Cards view" className="gap-1.5 px-2.5">
              <LayoutGrid className="size-3.5" />
              Cards
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {/* Main Content */}
      {isError ? (
        <ErrorState
          title="Failed to load font configurations"
          message={
            error instanceof Error
              ? error.message
              : "An unexpected error occurred while fetching font settings."
          }
          onRetry={() => refetch()}
        />
      ) : viewMode === "table" ? (
        <FontSettingsTable
          configs={filteredConfigs}
          isLoading={isLoading}
          hasSearch={Boolean(searchQuery.trim())}
          onInspect={setInspectTarget}
          onEdit={handleOpenEdit}
          onDelete={setDeleteTarget}
          onAddNew={handleOpenCreate}
        />
      ) : (
        <FontSettingsCardGrid
          configs={filteredConfigs}
          isLoading={isLoading}
          hasSearch={Boolean(searchQuery.trim())}
          onInspect={setInspectTarget}
          onEdit={handleOpenEdit}
          onDelete={setDeleteTarget}
          onAddNew={handleOpenCreate}
        />
      )}

      {/* Create / Edit Modal Dialog */}
      <FontConfigDialog
        open={dialogOpen}
        onOpenChange={(next) => {
          setDialogOpen(next);
          if (!next) setEditData(null);
        }}
        initialData={editData}
        existingConfigs={configs}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        onSubmitConfig={handleSubmitConfig}
      />

      {/* Read-Only Zone Inspector Modal */}
      <FontConfigDetailsDialog
        config={inspectTarget}
        open={Boolean(inspectTarget)}
        onOpenChange={(next) => {
          if (!next) setInspectTarget(null);
        }}
        onEdit={handleOpenEdit}
      />

      {/* Delete Confirmation Dialog */}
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
    </PageContainer>
  );
}

export default FontConfigurationPage;
