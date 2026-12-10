import { lazy, Suspense, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";
import { buildJourneyStops, type JourneyStopsInput } from "../utils/journeyStops";
import type { JourneyRouteMapProps } from "./JourneyRouteMap";
import type { Coordinates } from "@/features/stops/utils/coordinates";
import type { JourneyPathEdits } from "../utils/journeyPathEdits";

const JourneyRouteMap = lazy(async () => {
  try {
    const { JourneyRouteMap } = await import("./JourneyRouteMap");
    return { default: JourneyRouteMap };
  } catch {
    return {
      default: ({ timeline }: JourneyRouteMapProps) => (
        <>
          <p role="status" className="text-xs text-muted-foreground">The route map could not open.</p>
          {timeline}
        </>
      ),
    };
  }
});

export function JourneyFlow({
  canUsePAS,
  expanded,
  source,
  destination,
  waypoints,
  catalog,
  isReturn,
  pathScope,
  pathEdits,
  onPathEdit,
}: JourneyStopsInput & {
  canUsePAS: boolean;
  expanded: boolean;
  pathScope: string;
  pathEdits: JourneyPathEdits;
  onPathEdit: (legKey: string, point: Coordinates | null) => void;
}) {
  const stops = useMemo(
    () => canUsePAS ? buildJourneyStops({ source, destination, waypoints, catalog, isReturn }) : [],
    [canUsePAS, source, destination, waypoints, catalog, isReturn],
  );
  const timeline = (
    <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/20 p-4">
      <div className="flex items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full bg-success ring-2 ring-success/20" />
        <span className="truncate text-xs font-semibold text-foreground">
          {source || <span className="italic text-muted-foreground">Origin</span>}
        </span>
        <Badge variant="secondary" className="ml-auto shrink-0 uppercase">Source</Badge>
      </div>
      {waypoints.length > 0 ? (
        <div className="my-1 ml-1 flex flex-col gap-2 border-l-2 border-border/80 pl-3">
          {waypoints.map((via, index) => (
            <div key={via.id || index} className="flex items-center gap-2 py-0.5">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary tabular-nums">
                {index + 1}
              </span>
              <span className="flex-1 truncate text-xs text-foreground/90">{via.name}</span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">Via #{index + 1}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="my-1 ml-1 border-l-2 border-dashed border-border/60 py-1.5 pl-3">
          <span className="text-xs italic text-muted-foreground">Non-stop direct trip</span>
        </div>
      )}
      <div className="flex items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full bg-destructive ring-2 ring-destructive/20" />
        <span className="truncate text-xs font-semibold text-foreground">
          {destination || <span className="italic text-muted-foreground">Terminus</span>}
        </span>
        <Badge variant="secondary" className="ml-auto shrink-0 uppercase">Dest</Badge>
      </div>
    </div>
  );

  if (!stops.some((stop) => stop.coordinates)) {
    return (
      <>
        {stops.length > 0 && (
          <p className="text-xs text-muted-foreground">
            No {isReturn ? "Down Route" : "Up Route"} coordinates are available for these stops.
          </p>
        )}
        {timeline}
      </>
    );
  }

  return (
    <Suspense fallback={
      <div role="status" className={cn(expanded && "md:flex-1")}>
        <span className="sr-only">Loading route map…</span>
        <Skeleton className={cn(
          "rounded-lg",
          expanded ? "h-[clamp(22rem,60dvh,38rem)] md:h-full" : "h-[clamp(20rem,48dvh,34rem)]",
        )} />
      </div>
    }>
      <JourneyRouteMap
        stops={stops}
        isReturn={isReturn}
        timeline={timeline}
        expanded={expanded}
        pathScope={pathScope}
        pathEdits={pathEdits}
        onPathEdit={onPathEdit}
      />
    </Suspense>
  );
}
