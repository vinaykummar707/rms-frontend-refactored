import { Play, Square, Volume2, VolumeX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AVAILABLE_LANGUAGES } from "@/config/constants/languages";
import { getBitmapColumns } from "@/shared/utils/measurements";
import { cn } from "cn";
import type { IRouteStopRecord } from "@/shared/types/routeConfigV2";

export type StopPlaybackPhase = "idle" | "playing_stage" | "playing_stop";

interface InternalStopsTimelineProps {
  stopsRecords: IRouteStopRecord[];
  activeStopId?: string | null;
  activeLanguage?: string | null;
  playbackPhase: StopPlaybackPhase;
  playingStopAnnouncementKey: string | null;
  playingSlideAudioUrl: string | null;
  simStage: "none" | "current" | "next" | "arriving";
  onToggleStopAudio: (url?: string | null) => void;
  onPreviewStopLanguage: (stop: IRouteStopRecord, langCode: string) => void;
}

export function getStopRoleLabel(index: number, total: number): {
  label: string;
  variant: "success" | "secondary" | "destructive";
} {
  if (index === 0) return { label: "Source", variant: "success" };
  if (total > 1 && index === total - 1) return { label: "Destination", variant: "destructive" };
  return { label: `Via #${index}`, variant: "secondary" };
}

export function InternalStopsTimeline({
  stopsRecords,
  activeStopId,
  activeLanguage,
  playbackPhase,
  playingStopAnnouncementKey,
  playingSlideAudioUrl,
  simStage,
  onToggleStopAudio,
  onPreviewStopLanguage,
}: InternalStopsTimelineProps) {
  const total = stopsRecords.length;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Stop track timeline
        </h3>
        <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
          {total} {total === 1 ? "stop" : "stops"}
        </Badge>
      </div>

      <ol
        aria-label="Stops track timeline"
        className="flex flex-col rounded-xl border border-border/70 bg-surface-sunken/50 p-2.5"
      >
        {stopsRecords.map((stop, stopIdx) => {
          const isFirst = stopIdx === 0;
          const isLast = stopIdx === total - 1;
          const isActiveStop = activeStopId === stop.stopId;
          const isPlayingThisStop =
            Boolean(stop.audioFileUrl) && playingSlideAudioUrl === stop.audioFileUrl;
          const role = getStopRoleLabel(stopIdx, total);
          const isPlayingThisStopChained = isActiveStop && playbackPhase !== "idle";

          return (
            <li key={`${stop.stopId}_${stopIdx}`} className="contents">
              <div className="flex items-stretch gap-3">
                {/* Left track column matching JourneyFlow */}
                <div className="flex w-6 shrink-0 flex-col items-center">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "w-0.5 flex-1",
                      isFirst ? "bg-transparent" : "bg-border"
                    )}
                  />
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition-all",
                      isFirst
                        ? "bg-success text-success-foreground shadow-2xs ring-2 ring-success/20"
                        : isLast
                        ? "bg-destructive text-destructive-foreground shadow-2xs ring-2 ring-destructive/20"
                        : isActiveStop
                        ? "bg-primary text-primary-foreground shadow-2xs ring-2 ring-primary/25"
                        : "border border-brand-border bg-brand-subtle text-brand-subtle-foreground",
                      isActiveStop && (isFirst || isLast) && "ring-primary/50"
                    )}
                  >
                    {stopIdx + 1}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "w-0.5 flex-1",
                      isLast ? "bg-transparent" : "bg-border"
                    )}
                  />
                </div>

                {/* Right stop card */}
                <div
                  className={cn(
                    "my-1 flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border shadow-2xs transition-colors",
                    isActiveStop
                      ? "border-brand-border bg-card ring-1 ring-primary/25 shadow-surface"
                      : "border-border bg-card hover:border-brand-border"
                  )}
                >
                  <div
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2.5",
                      isActiveStop ? "bg-surface-tinted" : "bg-muted"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {stop.stopName}
                        </p>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        <Badge
                          variant={role.variant}
                          className="h-4 px-1.5 text-[10px] font-semibold uppercase tracking-wide"
                        >
                          {role.label}
                        </Badge>
                        {isPlayingThisStopChained && (
                          <Badge
                            variant="brand"
                            className="h-4 px-1.5 text-[10px] font-semibold uppercase tracking-wide gap-1"
                          >
                            <Volume2 className="size-2.5 animate-pulse" />
                            <span>
                              {playbackPhase === "playing_stage" ? "Stage" : "Stop"}
                            </span>
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {stop.audioFileUrl ? (
                        <Button
                          type="button"
                          size="xs"
                          variant={isPlayingThisStop ? "primary" : "secondary"}
                          aria-label={
                            isPlayingThisStop
                              ? `Stop audio for ${stop.stopName}`
                              : `Play stop audio for ${stop.stopName}`
                          }
                          onClick={() => onToggleStopAudio(stop.audioFileUrl)}
                        >
                          {isPlayingThisStop ? (
                            <>
                              <Square className="fill-current" data-icon="inline-start" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Play className="fill-current" data-icon="inline-start" />
                              <span>Play Audio</span>
                            </>
                          )}
                        </Button>
                      ) : (
                        <Badge variant="warning">
                          <VolumeX className="size-3 shrink-0" /> No Stop Audio
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Language announcement play buttons */}
                  <div className="bg-surface-sunken/35 px-3.5 py-2.5">
                    {stop.languages.length === 0 ? (
                      <div className="text-xs text-muted-foreground italic">
                        No language entries generated for this stop.
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {stop.languages.map((langRec) => {
                          const langCodeLower = langRec.language.toLowerCase();
                          const langMeta = AVAILABLE_LANGUAGES.find(
                            (l) => l.code.toLowerCase() === langCodeLower
                          );
                          const langLabel = langMeta?.label || langRec.language.toUpperCase();
                          const isActiveLang =
                            isActiveStop &&
                            activeLanguage?.toLowerCase() === langCodeLower;
                          const announcementKey = `${stop.stopId}:${langCodeLower}:${simStage}`;
                          const isPlayingThisLang =
                            playbackPhase !== "idle" &&
                            playingStopAnnouncementKey === announcementKey;
                          const hasBitmap = Boolean(langRec.bitmap);
                          const bitmapCols = hasBitmap ? getBitmapColumns(langRec.bitmap) : 0;

                          return (
                            <Button
                              key={`${stop.stopId}_${langRec.language}`}
                              type="button"
                              size="xs"
                              variant={isActiveLang ? "primary" : "secondary"}
                              onClick={() => onPreviewStopLanguage(stop, langRec.language)}
                              aria-label={
                                isPlayingThisLang
                                  ? `Stop ${langLabel} announcement for ${stop.stopName}`
                                  : `Play ${langLabel} announcement for ${stop.stopName}`
                              }
                              title={
                                hasBitmap
                                  ? `${langLabel} (${bitmapCols} cols) — ${langRec.translitaratedtext || stop.stopName}`
                                  : `${langLabel} (No bitmap) — ${langRec.translitaratedtext || stop.stopName}`
                              }
                              className={cn(
                                "gap-1.5 font-semibold",
                                isActiveLang &&
                                  "ring-2 ring-primary/35 ring-offset-1 ring-offset-card"
                              )}
                            >
                              {isPlayingThisLang ? (
                                <Square className="fill-current" data-icon="inline-start" />
                              ) : (
                                <Play className="fill-current" data-icon="inline-start" />
                              )}
                              <span>{langLabel}</span>
                              <span className="font-mono text-[10px] uppercase opacity-75">
                                {langRec.language}
                              </span>
                            </Button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Direct trip indicator between Source and Dest when there are no via stops */}
              {total === 2 && isFirst && (
                <div className="flex items-stretch gap-3">
                  <div className="flex w-6 shrink-0 flex-col items-center">
                    <span
                      aria-hidden="true"
                      className="min-h-6 w-0.5 flex-1 border-l-2 border-dashed border-border/80"
                    />
                  </div>
                  <div className="my-1 flex min-w-0 flex-1 items-center px-1">
                    <span className="rounded-md border border-dashed border-border bg-card px-2.5 py-1 text-[11px] italic text-muted-foreground">
                      Non-stop direct trip
                    </span>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
