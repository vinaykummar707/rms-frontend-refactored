import { ActionTooltip } from "@/components/common/ActionTooltip";
import { EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FONT_ZONE_META,
  parseFontConfigStructure,
} from "@/features/fontSettings/schemas/fontConfig.schema";
import { formatDate } from "@/shared/utils/dateUtils";
import { type ITextConfig, texts } from "@/shared/types/textConfig";
import { Eye, Languages, Pencil, Plus, Trash2 } from "lucide-react";

interface FontSettingsCardGridProps {
  configs: ITextConfig[];
  isLoading?: boolean;
  hasSearch?: boolean;
  onInspect: (config: ITextConfig) => void;
  onEdit: (config: ITextConfig) => void;
  onDelete: (config: ITextConfig) => void;
  onAddNew: () => void;
}

export function FontSettingsCardGrid({
  configs,
  isLoading = false,
  hasSearch = false,
  onInspect,
  onEdit,
  onDelete,
  onAddNew,
}: FontSettingsCardGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-64 w-full rounded-xl" />
        ))}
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
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {configs.map((item) => {
        const parsed = parseFontConfigStructure(
          typeof item.config === "string" ||
            (item.config && typeof item.config === "object")
            ? item.config
            : undefined
        );

        const configuredCount = texts.filter((k) => {
          const z = parsed[k];
          return Boolean(
            z.fontHeight.trim() ||
              z.fontFamily8.trim() ||
              z.fontFamily16.trim() ||
              z.fontFamily32.trim()
          );
        }).length;

        return (
          <Card
            key={item.id}
            className="gap-0 border-border/85 bg-card py-0 shadow-surface"
          >
            <CardHeader className="border-b border-border/70 bg-surface-tinted/45 px-4 py-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle font-mono text-xs font-bold uppercase text-brand-subtle-foreground shadow-2xs">
                    {item.code.slice(0, 3)}
                  </span>
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base capitalize">
                      {item.name}
                    </CardTitle>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      Code: {item.code}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={configuredCount > 0 ? "success" : "secondary"}
                  className="shrink-0 font-mono text-[10px] tabular-nums"
                >
                  {configuredCount}/{texts.length} zones
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="divide-y divide-border/60 px-4 py-2 text-xs">
              {texts.map((zoneKey) => {
                const meta = FONT_ZONE_META[zoneKey];
                const z = parsed[zoneKey];
                const families =
                  z.fontFamily16 || z.fontFamily8 || z.fontFamily32 || "Fallback";
                return (
                  <div
                    key={zoneKey}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <span className="truncate font-medium text-muted-foreground">
                      {meta.label}
                    </span>
                    <div className="flex min-w-0 items-center gap-1.5">
                      {z.fontHeight && (
                        <Badge
                          variant="outline"
                          className="h-4 shrink-0 px-1.5 font-mono text-[10px] tabular-nums"
                        >
                          {z.fontHeight}
                        </Badge>
                      )}
                      <span
                        className="max-w-32 truncate font-mono text-[11px] text-foreground"
                        title={families}
                      >
                        {families}
                      </span>
                    </div>
                  </div>
                );
              })}
            </CardContent>

            <CardFooter className="flex items-center justify-between gap-2 border-t border-border/70 bg-surface-tinted/35 px-4 py-2.5">
              <span className="text-[11px] tabular-nums text-muted-foreground">
                Updated {formatDate(item.updated_at || item.created_at)}
              </span>
              <div className="flex items-center gap-1">
                <ActionTooltip label="Inspect all zones">
                  <Button
                    type="button"
                    variant="neutral"
                    size="icon-xs"
                    onClick={() => onInspect(item)}
                    aria-label={`Inspect font zones for ${item.name}`}
                  >
                    <Eye className="size-3.5" />
                  </Button>
                </ActionTooltip>
                <ActionTooltip label="Edit">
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
                <ActionTooltip label="Delete">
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
            </CardFooter>
          </Card>
        );
      })}
    </div>
  );
}
