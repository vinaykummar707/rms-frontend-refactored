import { lazy } from "react";
import type { JourneyRouteMapProps } from "./JourneyRouteMap";

export const LazyJourneyRouteMap = lazy(async () => {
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
