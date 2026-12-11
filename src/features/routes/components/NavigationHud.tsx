import { useState } from "react";
import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  GitMerge,
  LocateFixed,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import {
  formatNavDistance,
  formatNavDuration,
  type ManeuverKind,
  type NavigationSnapshot,
} from "../utils/turnByTurnNavigation";
import type { PreviewSimulationControls } from "../utils/usePreviewNavigationSimulation";

const MANEUVER_ICONS: Record<ManeuverKind, LucideIcon> = {
  depart: Navigation,
  straight: ArrowUp,
  "slight-left": ArrowUpLeft,
  left: CornerUpLeft,
  "sharp-left": CornerUpLeft,
  "slight-right": ArrowUpRight,
  right: CornerUpRight,
  "sharp-right": CornerUpRight,
  uturn: RotateCcw,
  roundabout: RotateCcw,
  merge: GitMerge,
  ramp: ArrowUpRight,
  arrive: Flag,
};

export function ManeuverIcon({ kind, className }: { kind: ManeuverKind; className?: string }) {
  const Icon = MANEUVER_ICONS[kind] ?? ArrowUp;
  return <Icon aria-hidden="true" className={className} />;
}

interface NavigationHudProps {
  snapshot: NavigationSnapshot;
  is3D: boolean;
  onToggle3D: () => void;
  followBus: boolean;
  onRecenter: () => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  isFinished: boolean;
  previewControls?: PreviewSimulationControls;
  totalStops: number;
  showTurnBanner?: boolean;
  showBottomBar?: boolean;
  showFloatingControls?: boolean;
}

export function NavigationHud({
  snapshot,
  is3D,
  onToggle3D,
  followBus,
  onRecenter,
  voiceEnabled,
  onToggleVoice,
  isFinished,
  previewControls,
  totalStops,
  showTurnBanner = true,
  showBottomBar = true,
  showFloatingControls = true,
}: NavigationHudProps) {
  const [stepsOpen, setStepsOpen] = useState(false);

  const {
    primaryManeuver,
    thenManeuver,
    metersToNextManeuver,
    metersToNextStop,
    etaSecondsToNextStop,
    totalRemainingMeters,
    totalRemainingSeconds,
    nextStopName,
    upcomingSteps,
    isApproachingTurn,
  } = snapshot;

  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  if (!showTurnBanner && !showBottomBar && !showFloatingControls) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-3">
      {/* TOP BAR: Google Maps–style Maneuver Banner */}
      {showTurnBanner ? (
        <div className="flex max-w-[calc(100%-3.25rem)] flex-col items-start gap-1.5 sm:max-w-[min(28rem,calc(100%-3.25rem))]">
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "pointer-events-auto flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 shadow-lg backdrop-blur-sm transition-colors",
              isFinished || primaryManeuver.maneuverKind === "arrive"
                ? "border-success/50 bg-success text-success-foreground"
                : isApproachingTurn
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-brand-border bg-brand-emphasis text-brand-emphasis-foreground",
            )}
          >
            <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-background/15">
              <ManeuverIcon kind={primaryManeuver.maneuverKind} className="size-6" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-lg font-extrabold tracking-tight tabular-nums sm:text-xl">
                  {isFinished ? "Arrived" : formatNavDistance(metersToNextManeuver)}
                </span>
                <span className="truncate text-[11px] font-semibold uppercase tracking-wider opacity-85">
                  Next: {nextStopName}
                </span>
              </div>
              <p className="line-clamp-2 text-xs font-semibold leading-snug sm:text-sm">
                {isFinished ? `Arrived at ${nextStopName}` : primaryManeuver.instructionText}
              </p>
            </div>

            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              className="shrink-0 text-current hover:bg-background/15 hover:text-current"
              aria-expanded={stepsOpen}
              aria-label={stepsOpen ? "Hide upcoming turns" : "Show upcoming turns"}
              onClick={() => setStepsOpen((open) => !open)}
            >
              {stepsOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            </Button>
          </div>

          {/* Secondary "Then" Pill */}
          {thenManeuver && !isFinished && (
            <div className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-card/95 px-2.5 py-1 text-xs text-card-foreground shadow-md backdrop-blur-sm">
              <span className="font-semibold text-muted-foreground">Then</span>
              <ManeuverIcon kind={thenManeuver.maneuverKind} className="size-3.5 shrink-0 text-primary" />
              <span className="truncate font-medium">{thenManeuver.instructionText}</span>
            </div>
          )}

          {/* Expandable Upcoming Turn-by-Turn Steps List */}
          {stepsOpen && (
            <div className="pointer-events-auto max-h-56 w-full overflow-y-auto rounded-xl border border-border bg-card/95 p-2 text-card-foreground shadow-lg backdrop-blur-sm">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Upcoming maneuvers
                </span>
                <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                  {upcomingSteps.length} steps
                </Badge>
              </div>
              <ol className="space-y-1">
                {upcomingSteps.slice(0, 25).map((step, idx) => (
                  <li
                    key={step.id}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs",
                      idx === 0
                        ? "border border-brand-border bg-brand-subtle text-brand-subtle-foreground"
                        : "hover:bg-surface-hover",
                    )}
                  >
                    <ManeuverIcon kind={step.maneuverKind} className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate font-medium">{step.instructionText}</span>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {step.maneuverKind === "arrive" ? "Stop" : formatNavDistance(step.distanceMeters)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      ) : (
        <div />
      )}

      {/* BOTTOM ROW: Floating Controls + Optional Telemetry & Preview Controls */}
      {(showFloatingControls || showBottomBar) && (
        <div className="flex flex-col gap-2">
          {showFloatingControls && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {!followBus && (
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    className="pointer-events-auto shadow-md"
                    onClick={onRecenter}
                  >
                    <LocateFixed data-icon="inline-start" /> Re-center
                  </Button>
                )}
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-border bg-card/95 p-1 shadow-md backdrop-blur-sm">
                <Button
                  type="button"
                  size="xs"
                  variant={is3D ? "default" : "ghost"}
                  aria-pressed={is3D}
                  onClick={onToggle3D}
                  title={is3D ? "Switch to 2D top-down view" : "Switch to 3D navigation tilt"}
                >
                  {is3D ? "3D" : "2D"}
                </Button>
                {canSpeak && (
                  <Button
                    type="button"
                    size="xs"
                    variant={voiceEnabled ? "soft" : "ghost"}
                    aria-pressed={voiceEnabled}
                    onClick={onToggleVoice}
                    title={voiceEnabled ? "Mute turn voice prompts" : "Enable turn voice prompts"}
                  >
                    {voiceEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                    <span className="hidden sm:inline">Voice</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          {showBottomBar && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/95 px-3 py-2 text-card-foreground shadow-lg backdrop-blur-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Next stop · {nextStopName}
                  </p>
                  <p className="font-mono text-sm font-bold tabular-nums">
                    {formatNavDuration(etaSecondsToNextStop)}
                    <span className="mx-1.5 text-muted-foreground">·</span>
                    {formatNavDistance(metersToNextStop)}
                  </p>
                </div>
                <div className="border-l border-border pl-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Total remaining
                  </p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {formatNavDistance(totalRemainingMeters)}
                    {totalRemainingSeconds !== null && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        ({formatNavDuration(totalRemainingSeconds)})
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {previewControls && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant={previewControls.isPlaying ? "secondary" : "default"}
                    onClick={previewControls.isPlaying ? previewControls.pause : previewControls.play}
                  >
                    {previewControls.isPlaying ? (
                      <>
                        <Pause className="size-3.5" data-icon="inline-start" /> Pause
                      </>
                    ) : (
                      <>
                        <Play className="size-3.5" data-icon="inline-start" />
                        {previewControls.isFinished ? "Replay" : "Simulate"}
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    disabled={previewControls.currentStopIndex === 0 && previewControls.segmentProgress === 0}
                    onClick={() => previewControls.jumpToStop(Math.max(0, previewControls.currentStopIndex - 1))}
                    aria-label="Previous stop"
                    title="Previous stop"
                  >
                    <SkipBack className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    disabled={previewControls.isFinished || totalStops < 2}
                    onClick={() =>
                      previewControls.jumpToStop(Math.min(totalStops - 1, previewControls.currentStopIndex + 1))
                    }
                    aria-label="Next stop"
                    title="Next stop"
                  >
                    <SkipForward className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    onClick={previewControls.reset}
                    aria-label="Reset preview simulation"
                    title="Reset"
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                  <div className="flex items-center rounded-md border border-border bg-surface-sunken p-0.5">
                    {[1, 4, 10, 25].map((scale) => (
                      <Button
                        key={scale}
                        type="button"
                        size="xs"
                        variant={previewControls.timeScale === scale ? "secondary" : "ghost"}
                        className="h-5 px-1.5 font-mono text-[10px]"
                        onClick={() => previewControls.setTimeScale(scale)}
                      >
                        {scale}x
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
