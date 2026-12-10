import { useEffect, useRef, useState } from "react";
import { Marker, NavigationControl, type MapRef } from "react-map-gl/maplibre";
import { AlertCircle, ArrowDown, ArrowUp, LocateFixed, MapPin } from "lucide-react";
import { cn } from "cn";
import { env } from "@/config/env";
import { OpenFreeMap } from "@/components/common/OpenFreeMap";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  formatCoordinate,
  isValidCoordinates,
  type Coordinates,
  type StopDirection,
} from "@/features/stops/utils/coordinates";
import {
  getCurrentLocation,
  type CurrentLocation,
} from "@/features/stops/utils/geolocation";
import { StopAddressSearch } from "./StopAddressSearch";

const STREET_ZOOM = 17;

const directions = {
  up: { label: "Up Route", Icon: ArrowUp, color: "bg-info text-info-foreground", pin: "fill-info text-info-foreground" },
  down: { label: "Down Route", Icon: ArrowDown, color: "bg-warning text-warning-foreground", pin: "fill-warning text-warning-foreground" },
};

function DirectionPin({ direction, active }: { direction: StopDirection; active?: boolean }) {
  const { label, Icon, color, pin } = directions[direction];
  return (
    <div className="relative flex flex-col items-center">
      <span className={cn(
        "absolute bottom-full mb-1 flex items-center gap-1 whitespace-nowrap rounded-full border border-background px-2 py-0.5 text-xs font-medium shadow-sm",
        active ? "left-1/2 -translate-x-1/2" : "left-full",
        color,
      )}>
        <Icon className="size-3" aria-hidden="true" />
        {label}
      </span>
      <MapPin className={cn(active ? "size-9" : "size-7", "drop-shadow-md", pin)} aria-hidden="true" />
    </div>
  );
}

interface StopLocationPickerDialogProps {
  onClose: () => void;
  direction: StopDirection;
  initialLocation: Coordinates | null;
  oppositeLocation: Coordinates | null;
  onConfirm: (direction: StopDirection, coordinates: Coordinates) => void;
}

export function StopLocationPickerDialog({
  onClose,
  direction,
  initialLocation,
  oppositeLocation,
  onConfirm,
}: StopLocationPickerDialogProps) {
  const mapRef = useRef<MapRef>(null);
  const gpsRequest = useRef(0);
  const [selected, setSelected] = useState(initialLocation);
  const [currentLocation, setCurrentLocation] = useState<CurrentLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [moving, setMoving] = useState(false);
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [tileError, setTileError] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const defaultCenter = {
    latitude: env.VITE_MAP_DEFAULT_LATITUDE,
    longitude: env.VITE_MAP_DEFAULT_LONGITUDE,
  };
  const center = selected ?? oppositeLocation ?? defaultCenter;
  const oppositeDirection = direction === "up" ? "down" : "up";
  const { label } = directions[direction];
  const mapReady = mapStatus === "ready";

  useEffect(() => {
    if (mapStatus !== "loading") return;
    const timeout = window.setTimeout(() => setMapStatus("failed"), 12000);
    return () => window.clearTimeout(timeout);
  }, [mapStatus]);

  useEffect(() => () => { gpsRequest.current += 1; }, []);

  function flyTo(coordinates: Coordinates, zoom = STREET_ZOOM) {
    mapRef.current?.flyTo({ center: [coordinates.longitude, coordinates.latitude], zoom, duration: 750 });
  }

  async function locate() {
    const request = ++gpsRequest.current;
    setLocating(true);
    setGeoError(null);
    try {
      const location = await getCurrentLocation();
      if (request !== gpsRequest.current) return;
      setCurrentLocation(location);
      setSelected(location);
      flyTo(location);
    } catch (error) {
      if (request !== gpsRequest.current) return;
      setGeoError(error instanceof Error ? error.message : "Unable to retrieve current location.");
    } finally {
      if (request === gpsRequest.current) setLocating(false);
    }
  }

  function selectOnMap(coordinates: Coordinates) {
    if (!isValidCoordinates(coordinates)) return;
    gpsRequest.current += 1;
    setLocating(false);
    setSelected(coordinates);
  }

  function confirm() {
    if (!selected || !mapReady || moving || locating) return;
    onConfirm(direction, selected);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }} disablePointerDismissal>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-7">
          <DialogTitle>Pick {label} location</DialogTitle>
          <DialogDescription>
            Pan or zoom the map to place the center pin on the correct side of the road.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-3">
          <StopAddressSearch
            disabled={!mapReady}
            onSelectResult={(result) => {
              setGeoError(null);
              selectOnMap(result.coordinates);
              flyTo(result.coordinates);
            }}
          />

          <div
            role="region"
            aria-label="Stop location map"
            className="relative isolate h-[clamp(13rem,47dvh,25rem)] overflow-hidden rounded-lg border bg-surface-sunken"
          >
            {mapStatus !== "failed" && (
              <OpenFreeMap
                ref={mapRef}
                initialViewState={{
                  ...center,
                  zoom: selected || oppositeLocation ? STREET_ZOOM : env.VITE_MAP_DEFAULT_ZOOM,
                }}
                dragRotate={false}
                touchPitch={false}
                style={{ width: "100%", height: "100%" }}
                onLoad={() => {
                  mapRef.current?.resize();
                  setMapStatus("ready");
                }}
                onError={() => {
                  if (mapReady) setTileError(true);
                  else setMapStatus("failed");
                }}
                onMoveStart={() => setMoving(true)}
                onMoveEnd={(event) => {
                  setMoving(false);
                  // Resize and flyTo also fire moveend. Only gestures change a draft here.
                  if (!mapReady || !event.originalEvent) return;
                  const { lat, lng } = event.target.getCenter().wrap();
                  // A centered zoom should neither select the initial viewport nor round a saved position.
                  if (Math.abs(lat - center.latitude) < 1e-8 && Math.abs(lng - center.longitude) < 1e-8) return;
                  selectOnMap({ latitude: lat, longitude: lng });
                }}
                onClick={(event) => {
                  if (!mapReady) return;
                  const { lat, lng } = event.lngLat.wrap();
                  const coordinates = { latitude: lat, longitude: lng };
                  selectOnMap(coordinates);
                  flyTo(coordinates, event.target.getZoom());
                }}
              >
                <NavigationControl position="top-right" showCompass={false} />
                {oppositeLocation && (
                  <Marker {...oppositeLocation} anchor="bottom">
                    <DirectionPin direction={oppositeDirection} />
                  </Marker>
                )}
                {currentLocation && (
                  <Marker {...currentLocation} anchor="center">
                    <div className="relative size-4 rounded-full border-2 border-background bg-primary ring-2 ring-primary/50">
                      <span className="absolute top-full left-1/2 mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-background px-1.5 text-xs text-foreground shadow-sm">
                        Your location
                      </span>
                    </div>
                  </Marker>
                )}
              </OpenFreeMap>
            )}
            {mapStatus === "loading" && (
              <div className="absolute inset-0 grid place-items-center" role="status">
                <Skeleton className="absolute inset-0 rounded-none" />
                <span className="relative flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner /> Loading map…
                </span>
              </div>
            )}
            {mapStatus === "failed" && (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-4">
                <Alert variant="destructive" role="alert">
                  <AlertCircle />
                  <AlertDescription>
                    The map could not load. Try again or enter the coordinates in the stop form.
                  </AlertDescription>
                </Alert>
                <Button
                  type="button"
                  onClick={() => {
                    setMoving(false);
                    setTileError(false);
                    setMapStatus("loading");
                  }}
                >
                  Retry map
                </Button>
              </div>
            )}
            {mapReady && (
              <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full">
                <DirectionPin direction={direction} active />
              </div>
            )}
          </div>

          {tileError && mapReady && (
            <Alert role="status">
              <AlertCircle />
              <AlertDescription>Some map details could not load. Check your connection before placing the pin.</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" size="sm" onClick={locate} disabled={!mapReady || locating}>
              {locating ? <Spinner data-icon="inline-start" /> : <LocateFixed data-icon="inline-start" />}
              {locating ? "Locating…" : "Use my location"}
            </Button>
            {currentLocation && (
              <p role="status" className="text-xs text-muted-foreground">
                GPS accuracy about {Math.round(currentLocation.accuracy)} m.
                {currentLocation.accuracy > 100 && " Adjust the pin before confirming."}
              </p>
            )}
          </div>
          {geoError && (
            <Alert variant="destructive" role="alert">
              <AlertCircle />
              <AlertDescription>{geoError}</AlertDescription>
            </Alert>
          )}

          {selected ? (
            <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-surface-tinted px-3 py-2 text-xs" aria-live="polite">
              <div>
                <dt className="text-muted-foreground">Latitude</dt>
                <dd className="font-mono text-sm tabular-nums">{formatCoordinate(selected.latitude)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Longitude</dt>
                <dd className="font-mono text-sm tabular-nums">{formatCoordinate(selected.longitude)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Move the pin or choose an address to select coordinates.</p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="button" onClick={confirm} disabled={!selected || !mapReady || moving || locating}>
            Confirm {label} location
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
