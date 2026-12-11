import { useState } from "react";
import { Marker, NavigationControl } from "react-map-gl/maplibre";
import { ArrowDown, ArrowUp, MapPin } from "lucide-react";
import { cn } from "cn";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatCoordinate,
  type Coordinates,
  type StopDirection,
} from "@/features/stops/utils/coordinates";

interface StopCoordinatePreviewDialogProps {
  stopName: string;
  direction: StopDirection;
  coordinates: Coordinates;
  oppositeCoordinates?: Coordinates | null;
  onClose: () => void;
}

const DIRECTION_META = {
  up: {
    label: "Upward Route",
    Icon: ArrowUp,
    badgeClass: "bg-info text-info-foreground",
    pinClass: "fill-info text-info-foreground",
  },
  down: {
    label: "Downward Route",
    Icon: ArrowDown,
    badgeClass: "bg-warning text-warning-foreground",
    pinClass: "fill-warning text-warning-foreground",
  },
} as const;

export function StopCoordinatePreviewDialog({
  stopName,
  direction,
  coordinates,
  oppositeCoordinates,
  onClose,
}: StopCoordinatePreviewDialogProps) {
  const [mapReady, setMapReady] = useState(false);
  const meta = DIRECTION_META[direction];
  const oppositeDirection: StopDirection = direction === "up" ? "down" : "up";
  const oppositeMeta = DIRECTION_META[oppositeDirection];
  const Icon = meta.Icon;
  const OppositeIcon = oppositeMeta.Icon;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader className="pr-7">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{stopName}</span>
            <Badge className={cn("gap-1", meta.badgeClass)}>
              <Icon className="size-3" aria-hidden="true" />
              {meta.label}
            </Badge>
          </DialogTitle>
          <DialogDescription className="font-mono text-xs tabular-nums">
            {formatCoordinate(coordinates.latitude, 6)}, {formatCoordinate(coordinates.longitude, 6)}
          </DialogDescription>
        </DialogHeader>

        <div
          role="region"
          aria-label={`Interactive map preview for ${stopName}`}
          className="relative isolate h-[clamp(16rem,50dvh,26rem)] overflow-hidden rounded-lg border border-border bg-surface-sunken"
        >
          <OpenFreeMap
            initialViewState={{
              latitude: coordinates.latitude,
              longitude: coordinates.longitude,
              zoom: 16.5,
            }}
            style={{ width: "100%", height: "100%" }}
            onLoad={() => setMapReady(true)}
          >
            <NavigationControl position="top-right" />

            {oppositeCoordinates && (
              <Marker
                latitude={oppositeCoordinates.latitude}
                longitude={oppositeCoordinates.longitude}
                anchor="bottom"
              >
                <div className="relative flex flex-col items-center opacity-85">
                  <span
                    className={cn(
                      "mb-1 flex items-center gap-1 whitespace-nowrap rounded-full border border-background px-2 py-0.5 text-[11px] font-medium shadow-sm",
                      oppositeMeta.badgeClass,
                    )}
                  >
                    <OppositeIcon className="size-3" aria-hidden="true" />
                    {oppositeMeta.label}
                  </span>
                  <MapPin className={cn("size-7 drop-shadow-md", oppositeMeta.pinClass)} aria-hidden="true" />
                </div>
              </Marker>
            )}

            <Marker
              latitude={coordinates.latitude}
              longitude={coordinates.longitude}
              anchor="bottom"
            >
              <div className="relative flex flex-col items-center">
                <span
                  className={cn(
                    "mb-1 flex items-center gap-1 whitespace-nowrap rounded-full border border-background px-2 py-0.5 text-xs font-medium shadow-sm",
                    meta.badgeClass,
                  )}
                >
                  <Icon className="size-3" aria-hidden="true" />
                  {meta.label}
                </span>
                <MapPin className={cn("size-9 drop-shadow-md", meta.pinClass)} aria-hidden="true" />
              </div>
            </Marker>
          </OpenFreeMap>

          {!mapReady && (
            <div role="status" className="absolute inset-0 grid place-items-center">
              <Skeleton className="absolute inset-0 rounded-none" />
              <span className="relative text-sm text-muted-foreground">Loading interactive map…</span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
