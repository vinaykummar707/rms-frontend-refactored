import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FONT_ZONE_META,
  parseFontConfigStructure,
} from "@/features/fontSettings/schemas/fontConfig.schema";
import { formatDate } from "@/shared/utils/dateUtils";
import { type ITextConfig, texts } from "@/shared/types/textConfig";
import { cn } from "cn";
import {
  AlignLeft,
  ArrowDownToLine,
  ArrowUpToLine,
  Hash,
  Languages,
  PanelLeft,
  Pencil,
} from "lucide-react";

const ZONE_ICONS: Record<(typeof texts)[number], React.ComponentType<{ className?: string }>> = {
  sideText: PanelLeft,
  text: AlignLeft,
  upperHalfText: ArrowUpToLine,
  lowerHalfText: ArrowDownToLine,
  routeNumber1: Hash,
  routeNumber2: Hash,
};

interface FontConfigDetailsDialogProps {
  config: ITextConfig | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (config: ITextConfig) => void;
}

export function FontConfigDetailsDialog({
  config,
  open,
  onOpenChange,
  onEdit,
}: FontConfigDetailsDialogProps) {
  if (!config) return null;

  const parsed = parseFontConfigStructure(
    typeof config.config === "string" ||
      (config.config && typeof config.config === "object")
      ? config.config
      : undefined
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="border-b border-border/80 bg-surface-tinted px-6 py-4">
          <div className="flex items-center gap-3 pr-8">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
              <Languages className="size-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-lg capitalize">
                  {config.name}
                </DialogTitle>
                <Badge variant="brand" className="font-mono uppercase">
                  {config.code}
                </Badge>
              </div>
              <DialogDescription>
                Created {formatDate(config.created_at)}
                {config.updated_at ? ` · Updated ${formatDate(config.updated_at)}` : ""}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto px-6 py-5 sm:grid-cols-2 lg:grid-cols-3">
          {texts.map((zoneKey) => {
            const meta = FONT_ZONE_META[zoneKey];
            const zoneProps = parsed[zoneKey];
            const ZoneIcon = ZONE_ICONS[zoneKey];
            const rows = [
              { label: "Font Height", value: zoneProps.fontHeight },
              { label: "Font Family (≤8px)", value: zoneProps.fontFamily8 },
              { label: "Font Family (9–16px)", value: zoneProps.fontFamily16 },
              { label: "Font Family (>16px)", value: zoneProps.fontFamily32 },
            ];

            return (
              <Card
                key={zoneKey}
                className="gap-0 border-border/85 bg-card py-0 shadow-2xs"
              >
                <CardHeader className="border-b border-border/70 bg-surface-tinted/50 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-brand-border/60 bg-brand-subtle text-brand-subtle-foreground">
                        <ZoneIcon className="size-3.5" />
                      </span>
                      <div className="min-w-0">
                        <CardTitle className="truncate text-sm font-semibold">
                          {meta.label}
                        </CardTitle>
                        <p className="truncate font-mono text-[10px] text-muted-foreground">
                          {meta.shortLabel}
                        </p>
                      </div>
                    </div>
                    <Badge variant={meta.badgeVariant} className="shrink-0 text-[10px]">
                      Zone
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="divide-y divide-border/60 px-4 py-1.5 text-xs">
                  {rows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <span className="text-muted-foreground">{row.label}</span>
                      <span
                        className={cn(
                          "max-w-[55%] truncate text-right font-mono font-medium",
                          row.value ? "text-foreground" : "text-muted-foreground/60"
                        )}
                        title={row.value || undefined}
                      >
                        {row.value || "Default fallback"}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <DialogFooter className="mx-0 mb-0 border-t border-border/80 bg-surface-tinted px-6 py-3.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onEdit(config);
            }}
          >
            <Pencil aria-hidden="true" data-icon="inline-start" />
            Edit Configuration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
