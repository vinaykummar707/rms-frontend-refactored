import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, LocateFixed, MapPin, X } from "lucide-react";
import { cn } from "cn";
import { env } from "@/config/env";
import { GoogleMapView } from "@/components/maps/GoogleMapView";
import { MapMarker } from "@/components/maps/MapOverlays";
import { flyToPoint } from "@/lib/maps/cameraUtils";
import { googleMapsConfigured } from "@/lib/maps/googleMapsConfig";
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

export const STOP_PICKER_DIRECTIONS = {
  up: {
    label: "Up Route",
    Icon: ArrowUp,
    color: "bg-info text-info-foreground",
    pin: "fill-info text-info-foreground",
  },
  down: {
    label: "Down Route",
    Icon: ArrowDown,
    color: "bg-warning text-warning-foreground",
    pin: "fill-warning text-warning-foreground",
  },
};

function DirectionPin({
  direction,
  active,
}: {
  direction: StopDirection;
  active?: boolean;
}) {
  const { label, Icon, color, pin } = STOP_PICKER_DIRECTIONS[direction];
  return (
    <div className="relative flex flex-col items-center">
      <span
        className={cn(
          "absolute bottom-full mb-1 flex items-center gap-1 whitespace-nowrap rounded-full border border-background px-2 py-0.5 text-xs font-medium shadow-sm",
          active ? "left-1/2 -translate-x-1/2" : "left-full",
          color,
        )}
      >
        <Icon className="size-3" aria-hidden="true" />
        {label}
      </span>
      <MapPin
        className={cn(active ? "size-9" : "size-7", "drop-shadow-md", pin)}
        aria-hidden="true"
      />
    </div>
  );
}

export interface StopLocationPickerProps {
  onClose: () => void;
  direction: StopDirection;
  initialLocation: Coordinates | null;
  oppositeLocation: Coordinates | null;
  onConfirm: (direction: StopDirection, coordinates: Coordinates) => void;
}

interface StopLocationPickerBodyProps extends StopLocationPickerProps {
  mapHeightClassName?: string;
  renderActions?: (actions: {
    confirm: () => void;
    cancel: () => void;
    canConfirm: boolean;
    label: string;
  }) => React.ReactNode;
}

export function StopLocationPickerBody({
  onClose,
  direction,
  initialLocation,
  oppositeLocation,
  onConfirm,
  mapHeightClassName = "h-[clamp(14rem,42dvh,22rem)]",
  renderActions,
}: StopLocationPickerBodyProps) {
  const mapRef = useRef<google.maps.Map | null>(null);
  const gpsRequest = useRef(0);
  // Camera moves started by code (search, GPS, click) must not be mistaken for a user pan.
  const programmaticUntil = useRef(0);
  const [selected, setSelected] = useState(initialLocation);
  const [currentLocation, setCurrentLocation] = useState<CurrentLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [moving, setMoving] = useState(false);
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "failed">(
    googleMapsConfigured ? "loading" : "failed",
  );
  const [geoError, setGeoError] = useState<string | null>(null);

  const initialKey = initialLocation
    ? `${initialLocation.latitude},${initialLocation.longitude}`
    : "";
  const [prevInitialKey, setPrevInitialKey] = useState(initialKey);
  if (initialKey !== prevInitialKey) {
    setPrevInitialKey(initialKey);
    if (initialLocation) {
      setSelected(initialLocation);
    }
  }

  const defaultCenter = {
    latitude: env.VITE_MAP_DEFAULT_LATITUDE,
    longitude: env.VITE_MAP_DEFAULT_LONGITUDE,
  };
  const center = selected ?? oppositeLocation ?? defaultCenter;
  const oppositeDirection: StopDirection = direction === "up" ? "down" : "up";
  const { label } = STOP_PICKER_DIRECTIONS[direction];
  const mapReady = mapStatus === "ready";
  const canConfirm = Boolean(selected && mapReady && !moving && !locating);

  useEffect(() => {
    if (mapStatus !== "loading") return;
    const timeout = window.setTimeout(() => setMapStatus("failed"), 12000);
    return () => window.clearTimeout(timeout);
  }, [mapStatus]);

  useEffect(
    () => () => {
      gpsRequest.current += 1;
    },
    [],
  );

  function flyTo(coordinates: Coordinates, zoom = STREET_ZOOM) {
    const map = mapRef.current;
    if (!map) return;
    programmaticUntil.current = performance.now() + 1200;
    flyToPoint(
      map,
      { lat: coordinates.latitude, lng: coordinates.longitude },
      zoom,
      750,
    );
  }

  const lastFlownInitialKey = useRef(initialKey);
  useEffect(() => {
    if (initialKey === lastFlownInitialKey.current) return;
    lastFlownInitialKey.current = initialKey;
    if (initialLocation && mapReady) {
      flyTo(initialLocation);
    }
  }, [initialKey, initialLocation, mapReady]);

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
      setGeoError(
        error instanceof Error
          ? error.message
          : "Unable to retrieve current location.",
      );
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
    <>
      <div className="flex min-w-0 flex-col gap-3">
        <div
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
            }
          }}
        >
          <StopAddressSearch
            disabled={!mapReady}
            onSelectResult={(result) => {
              setGeoError(null);
              selectOnMap(result.coordinates);
              flyTo(result.coordinates);
            }}
          />
        </div>

        <div
          role="region"
          aria-label="Stop location map"
          className={cn(
            "relative isolate overflow-hidden rounded-lg border border-border bg-surface-sunken",
            mapHeightClassName,
          )}
        >
          {mapStatus !== "failed" && (
            <GoogleMapView
              mapRef={mapRef}
              defaultCenter={{ lat: center.latitude, lng: center.longitude }}
              defaultZoom={
                selected || oppositeLocation
                  ? STREET_ZOOM
                  : env.VITE_MAP_DEFAULT_ZOOM
              }
              rotateTiltEnabled={false}
              gestureHandling="greedy"
              onMapReady={() => setMapStatus("ready")}
              onMapError={() => setMapStatus("failed")}
              onDragstart={() => setMoving(true)}
              onIdle={(event) => {
                setMoving(false);
                // Code-driven camera moves also go idle. Only gestures change a draft here.
                if (!mapReady || performance.now() < programmaticUntil.current)
                  return;
                const position = event.map.getCenter();
                if (!position) return;
                const lat = position.lat();
                const lng = position.lng();
                // A centered zoom should neither select the initial viewport nor round a saved position.
                if (
                  Math.abs(lat - center.latitude) < 1e-8 &&
                  Math.abs(lng - center.longitude) < 1e-8
                )
                  return;
                selectOnMap({ latitude: lat, longitude: lng });
              }}
              onClick={(event) => {
                const latLng = event.detail.latLng;
                if (!mapReady || !latLng) return;
                const coordinates = {
                  latitude: latLng.lat,
                  longitude: latLng.lng,
                };
                selectOnMap(coordinates);
                flyTo(coordinates, event.map.getZoom() ?? STREET_ZOOM);
              }}
            >
              {oppositeLocation && (
                <MapMarker
                  position={{
                    lat: oppositeLocation.latitude,
                    lng: oppositeLocation.longitude,
                  }}
                  anchor="bottom"
                >
                  <DirectionPin direction={oppositeDirection} />
                </MapMarker>
              )}
              {currentLocation && (
                <MapMarker
                  position={{
                    lat: currentLocation.latitude,
                    lng: currentLocation.longitude,
                  }}
                  anchor="center"
                >
                  <div className="relative size-4 rounded-full border-2 border-background bg-primary ring-2 ring-primary/50">
                    <span className="absolute top-full left-1/2 mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-background px-1.5 text-xs text-foreground shadow-sm">
                      Your location
                    </span>
                  </div>
                </MapMarker>
              )}
            </GoogleMapView>
          )}
          {mapStatus === "loading" && (
            <div
              className="absolute inset-0 grid place-items-center"
              role="status"
            >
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
                  The map could not load. Try again or enter the coordinates in
                  the stop form.
                </AlertDescription>
              </Alert>
              <Button
                type="button"
                onClick={() => {
                  setMoving(false);
                  setMapStatus(googleMapsConfigured ? "loading" : "failed");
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

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={locate}
            disabled={!mapReady || locating}
          >
            {locating ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <LocateFixed data-icon="inline-start" />
            )}
            {locating ? "Locating…" : "Use my location"}
          </Button>
          {currentLocation && (
            <p role="status" className="text-xs text-muted-foreground">
              GPS accuracy about {Math.round(currentLocation.accuracy)} m.
              {currentLocation.accuracy > 100 &&
                " Adjust the pin before confirming."}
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
          <dl
            className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface-tinted px-3 py-2 text-xs"
            aria-live="polite"
          >
            <div>
              <dt className="text-muted-foreground">Latitude</dt>
              <dd className="font-mono text-sm tabular-nums">
                {formatCoordinate(selected.latitude)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Longitude</dt>
              <dd className="font-mono text-sm tabular-nums">
                {formatCoordinate(selected.longitude)}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            Move the pin or choose an address to select coordinates.
          </p>
        )}
      </div>

      {renderActions ? (
        renderActions({ confirm, cancel: onClose, canConfirm, label })
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={confirm}
            disabled={!canConfirm}
          >
            Confirm {label} location
          </Button>
        </div>
      )}
    </>
  );
}

export function StopLocationPickerInline(props: StopLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { label, Icon, color } = STOP_PICKER_DIRECTIONS[props.direction];

  useEffect(() => {
    containerRef.current?.scrollIntoView?.({
      behavior: "smooth",
      block: "nearest",
    });
  }, []);

  return (
    <div
      ref={containerRef}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3.5 shadow-2xs"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border pb-2.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex size-5 shrink-0 items-center justify-center rounded-full",
                color,
              )}
              aria-hidden="true"
            >
              <Icon className="size-3" />
            </span>
            <h4 className="text-sm font-semibold text-foreground">
              Pick {label} location
            </h4>
          </div>
          <p className="text-xs text-muted-foreground">
            Pan or zoom the map to place the center pin on the correct side of
            the road.
          </p>
        </div>
        <Button
          type="button"
          variant="neutral"
          size="icon-xs"
          onClick={props.onClose}
          aria-label={`Close ${label} map picker`}
        >
          <X />
        </Button>
      </div>

      <StopLocationPickerBody {...props} />
    </div>
  );
}

