import { Volume2, VolumeX, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { KioskPasStage } from "@/features/busKiosk/utils/pasAudioPlayer";
import { cn } from "cn";
import type {
  AnnouncementMarkerItem,
  AnnouncementMarkerStatus,
  JourneyAnnouncementMarkerGroup,
} from "../utils/announcementMapMarkers";

const STAGE_META: Record<KioskPasStage, {
  label: string;
  pillClass: string;
  badgeVariant: "info" | "warning" | "success";
}> = {
  next: {
    label: "Next",
    pillClass: "border-info/50 bg-info-subtle text-info-subtle-foreground",
    badgeVariant: "info",
  },
  arriving: {
    label: "Arriving",
    pillClass: "border-warning/50 bg-warning-subtle text-warning-subtle-foreground",
    badgeVariant: "warning",
  },
  current: {
    label: "Current",
    pillClass: "border-success/50 bg-success-subtle text-success-subtle-foreground",
    badgeVariant: "success",
  },
};

const STATUS_LABELS: Record<AnnouncementMarkerStatus, string> = {
  upcoming: "Scheduled",
  queued: "Queued",
  playing: "Playing",
  played: "Played",
};

export function AnnouncementMarkerButton({
  group,
  selected,
  onSelect,
}: {
  group: JourneyAnnouncementMarkerGroup;
  selected: boolean;
  onSelect: () => void;
}) {
  const primary = group.items[0]!;
  const isPlaying = group.items.some((item) => item.status === "playing");
  const isQueued = group.items.some((item) => item.status === "queued");
  const allPlayed = group.items.every((item) => item.status === "played");
  const hasAnyAudio = group.items.some((item) => item.hasAudio);
  const stageText = group.items.map((item) => STAGE_META[item.stage].label).join(" + ");
  const summary = group.items
    .map((item) => `${STAGE_META[item.stage].label}: ${item.text} (${item.ruleLabel})`)
    .join(" | ");

  return (
    <button
      type="button"
      aria-label={summary}
      aria-expanded={selected}
      title={summary}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      className={cn(
        "inline-flex min-h-6 max-w-44 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        STAGE_META[primary.stage].pillClass,
        selected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
        isPlaying && "scale-105 ring-2 ring-primary shadow-md",
        isQueued && !isPlaying && "ring-2 ring-primary/60",
        allPlayed && !selected && "opacity-60 hover:opacity-100",
      )}
    >
      {hasAnyAudio ? (
        <Volume2 aria-hidden="true" className="size-3 shrink-0" />
      ) : (
        <VolumeX aria-hidden="true" className="size-3 shrink-0 opacity-75" />
      )}
      <span className="shrink-0">{stageText}</span>
      {!group.atStopPin && (
        <span className="truncate font-medium opacity-90">· {primary.stopName}</span>
      )}
    </button>
  );
}

function AnnouncementDetailRow({ item }: { item: AnnouncementMarkerItem }) {
  const meta = STAGE_META[item.stage];
  const lines = item.entries && item.entries.length > 1 ? item.entries : null;
  return (
    <div className="space-y-1.5 rounded-lg border border-border/80 bg-surface-sunken/60 p-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <Badge variant={meta.badgeVariant} className="h-4 px-1.5 text-[10px]">
            {meta.label}
          </Badge>
          <span className="text-xs font-semibold text-foreground">
            Stop {item.stopIndex + 1} · {item.stopName}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Badge variant={item.status === "playing" ? "default" : "outline"} className="h-4 px-1.5 text-[10px]">
            {STATUS_LABELS[item.status]}
          </Badge>
        </div>
      </div>
      {lines ? (
        <ul className="space-y-1 rounded-md border border-border/60 bg-card px-2 py-1.5 text-xs font-medium text-card-foreground">
          {lines.map((entry) => (
            <li key={entry.language} className="flex items-baseline gap-1.5">
              <span className="shrink-0 font-mono text-[10px] uppercase text-muted-foreground">
                {entry.language}
              </span>
              <span>{entry.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-border/60 bg-card px-2 py-1.5 text-xs font-medium text-card-foreground">
          {item.text}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{item.ruleLabel}</span>
        <span className="inline-flex items-center gap-1">
          {item.hasAudio ? (
            <>
              <Volume2 aria-hidden="true" className="size-3" /> Voice + LED
            </>
          ) : (
            <>
              <VolumeX aria-hidden="true" className="size-3" /> LED only
            </>
          )}
        </span>
      </div>
    </div>
  );
}

export function AnnouncementMarkerCard({
  group,
  onClose,
}: {
  group: JourneyAnnouncementMarkerGroup;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label="Scheduled stop announcement details"
      className="pointer-events-auto w-72 max-w-full rounded-xl border border-border bg-card/95 p-2.5 text-card-foreground shadow-lg backdrop-blur-sm"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {group.items.length > 1 ? `${group.items.length} announcements at point` : "Announcement trigger"}
        </p>
        <Button
          type="button"
          size="icon-xs"
          variant="neutral"
          aria-label="Close announcement details"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto">
        {group.items.map((item) => (
          <AnnouncementDetailRow key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}
