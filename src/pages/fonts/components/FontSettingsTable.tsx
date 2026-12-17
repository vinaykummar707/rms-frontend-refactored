import { useMemo, useState } from "react";
import { ActionTooltip } from "@/components/common/ActionTooltip";
import { DataTablePagination } from "@/components/common/DataTablePagination";
import { EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  FONT_ZONE_META,
  parseFontConfigStructure,
} from "@/features/fontSettings/schemas/fontConfig.schema";
import { formatDate } from "@/shared/utils/dateUtils";
import { type ITextConfig, texts } from "@/shared/types/textConfig";
import { Eye, Languages, Pencil, Plus, Trash2 } from "lucide-react";

interface FontSettingsTableProps {
  configs: ITextConfig[];
  isLoading?: boolean;
  hasSearch?: boolean;
  onInspect: (config: ITextConfig) => void;
  onEdit: (config: ITextConfig) => void;
  onDelete: (config: ITextConfig) => void;
  onAddNew: () => void;
}

export function FontSettingsTable({
  configs,
  isLoading = false,
  hasSearch = false,
  onInspect,
  onEdit,
  onDelete,
  onAddNew,
}: FontSettingsTableProps) {
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(configs.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedConfigs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return configs.slice(start, start + pageSize);
  }, [configs, safePage, pageSize]);

  if (isLoading) {
    return (
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="space-y-3 p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (configs.length === 0) {
    return (
      <EmptyState
        icon={<Languages className="size-5 text-brand-text" />}
        title={hasSearch ? "No matching languages found" : "No font configurations yet"}
        description={
          hasSearch
            ? "Try a different language name, code, or font family filter."
            : "Create your first language configuration to set height presets and font families across LED zones."
        }
        action={
          !hasSearch ? (
            <Button type="button" size="sm" onClick={onAddNew}>
              <Plus aria-hidden="true" data-icon="inline-start" />
              Add Language Setting
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[200px]">Language</TableHead>
            <TableHead className="w-[170px]">Height Presets</TableHead>
            <TableHead>Primary Families (8 / 16 / 32px)</TableHead>
            <TableHead className="w-[220px]">Configured Zones</TableHead>
            <TableHead className="w-[125px]">Updated</TableHead>
            <TableHead className="w-[130px] text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginatedConfigs.map((item) => {
            const parsed = parseFontConfigStructure(
              typeof item.config === "string" ||
                (item.config && typeof item.config === "object")
                ? item.config
                : undefined
            );

            const configuredZones = texts.filter((key) => {
              const z = parsed[key];
              return Boolean(
                z.fontHeight.trim() ||
                  z.fontFamily8.trim() ||
                  z.fontFamily16.trim() ||
                  z.fontFamily32.trim()
              );
            });

            const uniqueHeights = Array.from(
              new Set(
                texts
                  .flatMap((k) => parsed[k].fontHeight.split(","))
                  .map((h) => h.trim())
                  .filter(Boolean)
              )
            ).sort((a, b) => Number(a) - Number(b));

            const primaryZone =
              parsed.text.fontFamily8 ||
              parsed.text.fontFamily16 ||
              parsed.text.fontFamily32
                ? parsed.text
                : parsed[configuredZones[0] ?? "text"];

            return (
              <TableRow key={item.id}>
                <TableCell className="py-3 align-top">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/60 bg-brand-subtle font-mono text-xs font-bold uppercase text-brand-subtle-foreground">
                      {item.code.slice(0, 3)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold capitalize text-foreground">
                        {item.name}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        code: {item.code}
                      </p>
                    </div>
                  </div>
                </TableCell>

                <TableCell className="py-3 align-top">
                  {uniqueHeights.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {uniqueHeights.map((h) => (
                        <Badge
                          key={h}
                          variant="outline"
                          className="font-mono text-[11px] tabular-nums"
                        >
                          {h}px
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">Default (16px)</span>
                  )}
                </TableCell>

                <TableCell className="py-3 align-top">
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {[
                      { tier: "8px", val: primaryZone.fontFamily8 },
                      { tier: "16px", val: primaryZone.fontFamily16 },
                      { tier: "32px", val: primaryZone.fontFamily32 },
                    ].map(({ tier, val }) => (
                      <div
                        key={tier}
                        className="inline-flex items-center gap-1 rounded-md border border-border/75 bg-surface-tinted/50 px-2 py-0.5 text-[11px]"
                      >
                        <span className="font-medium text-muted-foreground">{tier}:</span>
                        <span className="max-w-28 truncate font-mono text-foreground">
                          {val || "Fallback"}
                        </span>
                      </div>
                    ))}
                  </div>
                </TableCell>

                <TableCell className="py-3 align-top">
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge
                      variant={configuredZones.length > 0 ? "success" : "secondary"}
                      className="font-mono text-[10px] tabular-nums"
                    >
                      {configuredZones.length}/{texts.length}
                    </Badge>
                    {configuredZones.slice(0, 3).map((zoneKey) => (
                      <Badge
                        key={zoneKey}
                        variant={FONT_ZONE_META[zoneKey].badgeVariant}
                        className="text-[10px]"
                      >
                        {FONT_ZONE_META[zoneKey].label}
                      </Badge>
                    ))}
                    {configuredZones.length > 3 && (
                      <span className="text-[11px] text-muted-foreground">
                        +{configuredZones.length - 3}
                      </span>
                    )}
                  </div>
                </TableCell>

                <TableCell className="py-3 align-top text-xs tabular-nums text-muted-foreground">
                  {formatDate(item.updated_at || item.created_at)}
                </TableCell>

                <TableCell className="py-3 text-right align-top">
                  <div className="inline-flex items-center justify-end gap-1">
                    <ActionTooltip label="View all 6 zones">
                      <Button
                        type="button"
                        variant="neutral"
                        size="icon-xs"
                        onClick={() => onInspect(item)}
                        aria-label={`View font zones for ${item.name}`}
                      >
                        <Eye className="size-3.5" />
                      </Button>
                    </ActionTooltip>
                    <ActionTooltip label="Edit font configuration">
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon-xs"
                        onClick={() => onEdit(item)}
                        aria-label={`Edit font configuration for ${item.name}`}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                    </ActionTooltip>
                    <ActionTooltip label="Delete font configuration">
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon-xs"
                        onClick={() => onDelete(item)}
                        aria-label={`Delete font configuration for ${item.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </ActionTooltip>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <DataTablePagination
        page={safePage}
        pageSize={pageSize}
        totalItems={configs.length}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
        onPageSizeChange={(next) => {
          setPageSize(next);
          setCurrentPage(1);
        }}
        itemLabel="languages"
      />
    </div>
  );
}
