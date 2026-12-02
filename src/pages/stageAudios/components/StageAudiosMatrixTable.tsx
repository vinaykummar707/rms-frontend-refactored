import { useMemo } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/StateFeedback";
import { StageAudioCell } from "./StageAudioCell";
import { STAGE_TYPES } from "@/shared/types/stageAudio";
import type {
  IStageAudio,
  StageType,
  IStageMatrixRow,
} from "@/shared/types/stageAudio";
import type { ILanguageOption } from "@/features/stops/services/edgeTtsService";
import { Languages } from "lucide-react";

export interface StageAudiosMatrixTableProps {
  rows: IStageMatrixRow[];
  isLoading: boolean;
  searchQuery: string;
  playingAudioUrl: string | null;
  onPlay: (url: string) => void;
  onAdd: (language: ILanguageOption, stageType: StageType) => void;
  onEdit: (audio: IStageAudio, language: ILanguageOption) => void;
  onDelete: (audio: IStageAudio) => void;
}

export function StageAudiosMatrixTable({
  rows,
  isLoading,
  searchQuery,
  playingAudioUrl,
  onPlay,
  onAdd,
  onEdit,
  onDelete,
}: StageAudiosMatrixTableProps) {
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.language.name.toLowerCase().includes(q) ||
        r.language.nativeName.toLowerCase().includes(q) ||
        r.language.code.toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-card p-3.5 md:grid-cols-4"
          >
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
          </div>
        ))}
      </div>
    );
  }

  if (filteredRows.length === 0) {
    return (
      <EmptyState
        icon={<Languages className="size-5 text-muted-foreground" />}
        title="No matching languages found"
        description={`No languages match your search filter "${searchQuery}". Try a different language name or clear the search.`}
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
      {/* Matrix Header */}
      <div className="grid grid-cols-1 border-b border-border bg-surface-sunken/85 text-xs font-semibold uppercase tracking-wider text-muted-foreground lg:grid-cols-12">
        <div className="flex items-center gap-1.5 border-b border-border p-3.5 lg:col-span-3 lg:border-r lg:border-b-0">
          <Languages className="size-3.5 text-primary" />
          <span>Language (Row)</span>
        </div>

        {STAGE_TYPES.map((stage, idx) => (
          <div
            key={stage.type}
            className={cn(
              "flex items-center justify-between gap-2 border-b border-border p-3.5 lg:col-span-3 lg:border-b-0",
              idx < STAGE_TYPES.length - 1 && "lg:border-r"
            )}
          >
            <div className="flex items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full bg-primary" />
              <span className="text-xs font-semibold text-foreground">
                {stage.label}
              </span>
            </div>
            <Badge variant="outline" className={stage.color}>
              {stage.shortLabel}
            </Badge>
          </div>
        ))}
      </div>

      {/* Matrix Rows */}
      <div className="divide-y divide-border/60">
        {filteredRows.map((row) => {
          const configuredInRow = Object.values(row.cells).filter(Boolean).length;

          return (
            <div
              key={row.language.code}
              className="grid grid-cols-1 transition-colors hover:bg-muted/15 lg:grid-cols-12"
            >
              <div className="flex flex-col justify-between gap-2 border-border/60 bg-muted/10 p-3.5 lg:col-span-3 lg:border-r">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {row.language.name}
                    </span>
                    <Badge variant="secondary" className="font-mono uppercase">
                      {row.language.code}
                    </Badge>
                  </div>
                  <span className="mt-0.5 block text-xs font-medium text-muted-foreground">
                    {row.language.nativeName}
                  </span>
                </div>

                <div className="flex items-center justify-between border-t border-border/50 pt-2 text-xs">
                  <span className="text-muted-foreground">Configured</span>
                  <Badge
                    variant={configuredInRow === 3 ? "success" : "outline"}
                    className="tabular-nums"
                  >
                    {configuredInRow} / 3
                  </Badge>
                </div>
              </div>

              {STAGE_TYPES.map((stage, idx) => {
                const cellAudio = row.cells[stage.type];
                const isPlaying = Boolean(
                  cellAudio && playingAudioUrl === cellAudio.url
                );

                return (
                  <div
                    key={stage.type}
                    className={cn(
                      "p-2.5 lg:col-span-3",
                      idx < STAGE_TYPES.length - 1 && "lg:border-r lg:border-border/60"
                    )}
                  >
                    <StageAudioCell
                      language={row.language}
                      stageType={stage.type}
                      audio={cellAudio}
                      isPlaying={isPlaying}
                      onPlay={onPlay}
                      onAdd={onAdd}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default StageAudiosMatrixTable;
