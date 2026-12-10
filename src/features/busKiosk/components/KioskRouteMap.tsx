import { Suspense } from "react";
import { LocateFixed } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { ExternalMapNavigationControls } from "@/features/routes/components/JourneyRouteMap";
import { LazyJourneyRouteMap } from "@/features/routes/components/LazyJourneyRouteMap";
import type { KioskParsedRoute, KioskStopStatus } from "../types/kiosk.types";

interface KioskRouteMapProps {
  route: KioskParsedRoute;
  isReturn: boolean;
  stopStatuses: KioskStopStatus[];
  currentStopIndex: number;
  segmentProgress: number;
  speedKmh?: number;
  isPlaying?: boolean;
  isFinished?: boolean;
  suppressVoice?: boolean;
  navigationControls: ExternalMapNavigationControls;
  onRoadLegsResolved?: (legMeters: Array<number | null>) => void;
}

export function KioskRouteMap({
  route,
  isReturn,
  stopStatuses,
  currentStopIndex,
  segmentProgress,
  speedKmh,
  isPlaying,
  isFinished,
  suppressVoice,
  navigationControls,
  onRoadLegsResolved,
}: KioskRouteMapProps) {
  const timeline = (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Route {route.routeNumber}</h3>
        <Badge variant="outline">Schematic view</Badge>
      </div>
      <ol aria-label="Stops in journey order" className="flex items-stretch gap-2 overflow-x-auto pb-2">
        {route.stops.map((stop, index) => {
          const status = stopStatuses[index] ?? "upcoming";
          const active = status === "current" || status === "arriving";
          return (
            <li key={index} className="flex min-w-28 flex-1 flex-col items-center gap-2 rounded-lg border bg-card p-2 text-center text-card-foreground">
              <span className={cn(
                "grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums",
                active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}>
                {index + 1}
              </span>
              <span className="text-sm font-semibold">{stop.name}</span>
              <span className="text-xs text-muted-foreground capitalize">{status}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{stop.cumulativeDistanceKm.toFixed(1)} km</span>
            </li>
          );
        })}
      </ol>
      {currentStopIndex < route.stops.length - 1 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Leg {currentStopIndex + 1} of {route.stops.length - 1} · {Math.round(segmentProgress * 100)}%
        </p>
      )}
    </div>
  );

  if (!route.journeyStops.some((stop) => stop.coordinates)) return timeline;

  return (
    <Suspense fallback={
      <div role="status" className="relative grid h-full place-items-center">
        <Skeleton className="absolute inset-0 rounded-none" />
        <span className="relative flex items-center gap-2 text-sm text-muted-foreground">
          <LocateFixed aria-hidden="true" className="size-4" /> Loading route map…
        </span>
      </div>
    }>
      <LazyJourneyRouteMap
        stops={route.journeyStops}
        isReturn={isReturn}
        timeline={timeline}
        headless
        navigationControls={navigationControls}
        onRoadLegsResolved={onRoadLegsResolved}
        liveBus={{
          currentStopIndex,
          segmentProgress,
          speedKmh,
          isPlaying,
          isFinished,
          suppressVoice,
        }}
      />
    </Suspense>
  );
}
