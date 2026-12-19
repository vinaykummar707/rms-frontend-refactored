import { Suspense, useMemo } from "react";
import { MapPin, Navigation } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";
import { buildJourneyStops, type JourneyStopsInput } from "@/features/routes/utils/journeyStops";
import { LazyJourneyRouteMap } from "@/features/routes/components/LazyJourneyRouteMap";
import type { Coordinates } from "@/features/stops/utils/coordinates";
import type { JourneyPathEdits } from "@/features/routes/utils/journeyPathEdits";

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
  const totalStops = 2 + waypoints.length;
  const timeline = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Journey timeline
        </h3>
        <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
          {totalStops} stops
        </Badge>
      </div>
      <ol
        aria-label="Stops in journey order"
        className="flex flex-col rounded-xl border border-border/70 bg-surface-sunken/50 p-2.5"
      >
        <li className="flex items-stretch gap-3">
          <div className="flex w-6 shrink-0 flex-col items-center">
            <span aria-hidden="true" className="w-0.5 flex-1 bg-transparent" />
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-[11px] font-bold text-success-foreground shadow-2xs ring-2 ring-success/20 tabular-nums">
              1
            </span>
            <span aria-hidden="true" className="w-0.5 flex-1 bg-border" />
          </div>
          <div className="my-1 flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-2xs transition-colors hover:border-brand-border">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-success/35 bg-success-subtle text-success-subtle-foreground">
                <Navigation className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">
                  {source || <span className="italic font-normal text-muted-foreground">Origin</span>}
                </p>
                <div className="mt-1 flex items-center gap-1.5">
                  <Badge variant="success" className="h-4 px-1.5 text-[10px] font-semibold uppercase tracking-wide">
                    Source
                  </Badge>
                </div>
              </div>
            </div>
          </div>
        </li>

        {waypoints.length > 0 ? (
          waypoints.map((via, index) => (
            <li key={via.id || index} className="flex items-stretch gap-3">
              <div className="flex w-6 shrink-0 flex-col items-center">
                <span aria-hidden="true" className="w-0.5 flex-1 bg-border" />
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-brand-border bg-brand-subtle text-[11px] font-bold text-brand-subtle-foreground tabular-nums">
                  {index + 2}
                </span>
                <span aria-hidden="true" className="w-0.5 flex-1 bg-border" />
              </div>
              <div className="my-1 flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-2xs transition-colors hover:border-brand-border">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                    <MapPin className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-foreground">{via.name}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge variant="brand" className="h-4 px-1.5 text-[10px] font-semibold uppercase tracking-wide">
                        Via #{index + 1}
                      </Badge>
                    </div>
                  </div>
                </div>
              </div>
            </li>
          ))
        ) : (
          <li className="flex items-stretch gap-3">
            <div className="flex w-6 shrink-0 flex-col items-center">
              <span aria-hidden="true" className="min-h-6 w-0.5 flex-1 border-l-2 border-dashed border-border/80" />
            </div>
            <div className="my-1 flex min-w-0 flex-1 items-center px-1">
              <span className="rounded-lg border border-dashed border-border bg-card px-2.5 py-1 text-[11px] italic text-muted-foreground">
                Non-stop direct trip
              </span>
            </div>
          </li>
        )}

        <li className="flex items-stretch gap-3">
          <div className="flex w-6 shrink-0 flex-col items-center">
            <span aria-hidden="true" className="w-0.5 flex-1 bg-border" />
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive text-[11px] font-bold text-destructive-foreground shadow-2xs ring-2 ring-destructive/20 tabular-nums">
              {totalStops}
            </span>
            <span aria-hidden="true" className="w-0.5 flex-1 bg-transparent" />
          </div>
          <div className="my-1 flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-2xs transition-colors hover:border-brand-border">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-destructive/35 bg-destructive-subtle text-destructive-subtle-foreground">
                <MapPin className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">
                  {destination || <span className="italic font-normal text-muted-foreground">Terminus</span>}
                </p>
                <div className="mt-1 flex items-center gap-1.5">
                  <Badge variant="destructive" className="h-4 px-1.5 text-[10px] font-semibold uppercase tracking-wide">
                    Destination
                  </Badge>
                </div>
              </div>
            </div>
          </div>
        </li>
      </ol>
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
      <LazyJourneyRouteMap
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
