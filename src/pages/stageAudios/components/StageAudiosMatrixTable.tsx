import { useMemo, useState, useEffect } from "react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTablePagination } from "@/components/common/DataTablePagination";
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
  canManage?: boolean;
  onPlay: (url: string) => void;
  onAdd: (language: ILanguageOption, stageType: StageType) => void;
  onEdit: (audio: IStageAudio, language: ILanguageOption) => void;
  onDelete: (audio: IStageAudio) => void;
  selectedLanguageCodes?: string[];
  onToggleSelect?: (code: string) => void;
  onSelectAll?: (checked: boolean) => void;
}

export function StageAudiosMatrixTable({
  rows,
  isLoading,
  searchQuery,
  playingAudioUrl,
  canManage = true,
  onPlay,
  onAdd,
  onEdit,
  onDelete,
  selectedLanguageCodes = [],
  onToggleSelect,
  onSelectAll,
}: StageAudiosMatrixTableProps) {
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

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

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));

  useEffect(() => {
    setCurrentPage(1);
  }, [filteredRows.length, pageSize]);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage, pageSize]);

  const showSelection = Boolean(onToggleSelect);
  const allSelected =
    filteredRows.length > 0 &&
    filteredRows.every((r) => selectedLanguageCodes.includes(r.language.code));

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
      <div className="grid grid-cols-1 border-b border-border bg-brand-subtle/45 text-xs font-semibold uppercase tracking-wider text-brand-subtle-foreground/85 lg:grid-cols-12">
        <div className="flex items-center gap-2 border-b border-border p-3.5 lg:col-span-3 lg:border-r lg:border-b-0">
          {showSelection && (
            <Checkbox
              checked={allSelected}
              onCheckedChange={(checked) => onSelectAll?.(Boolean(checked))}
              aria-label="Select all languages"
            />
          )}
          <Languages className="size-3.5 text-brand-text" />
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
        {paginatedRows.map((row) => {
          const configuredInRow = Object.values(row.cells).filter(Boolean).length;
          const isSelected = selectedLanguageCodes.includes(row.language.code);

          return (
            <div
              key={row.language.code}
              className={cn(
                "grid grid-cols-1 transition-colors hover:bg-muted/15 lg:grid-cols-12",
                isSelected && "bg-selection/35"
              )}
            >
              <div className="flex flex-col justify-between gap-2 border-border/60 bg-muted/10 p-3.5 lg:col-span-3 lg:border-r">
                <div>
                  <div className="flex items-center gap-2">
                    {showSelection && (
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => onToggleSelect?.(row.language.code)}
                        aria-label={`Select ${row.language.name}`}
                      />
                    )}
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
                      canManage={canManage}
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

      <DataTablePagination
        page={currentPage}
        pageSize={pageSize}
        totalItems={filteredRows.length}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        itemLabel="languages"
      />
    </div>
  );
}

export default StageAudiosMatrixTable;
