import { useEffect, useMemo, useState, type CSSProperties, type MutableRefObject, type ReactNode } from "react";
import {
  APIProvider,
  ColorScheme,
  Map,
  useMap,
  type MapEvent,
  type MapMouseEvent,
} from "@vis.gl/react-google-maps";
import { MapPinOff } from "lucide-react";
import { cn } from "cn";
import { EmptyState } from "@/components/common/StateFeedback";
import { useTheme } from "@/hooks/use-theme";
import { env } from "@/config/env";
import { googleMapsApiKey, googleMapsConfigured, googleMapsMapId } from "@/lib/maps/googleMapsConfig";

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

export interface GoogleMapViewProps {
  className?: string;
  style?: CSSProperties;
  defaultCenter?: google.maps.LatLngLiteral;
  defaultZoom?: number;
  defaultBounds?: google.maps.LatLngBoundsLiteral & { padding?: number | google.maps.Padding };
  /** Receives the underlying map once it has been created. */
  mapRef?: MutableRefObject<google.maps.Map | null>;
  onMapReady?: (map: google.maps.Map) => void;
  onClick?: (event: MapMouseEvent) => void;
  onDragstart?: (event: MapEvent) => void;
  onDragend?: (event: MapEvent) => void;
  onIdle?: (event: MapEvent) => void;
  /** Hides Google's own zoom buttons when the surface renders its controls. */
  zoomControl?: boolean;
  /** Set false to lock the map north-up and flat (two-finger rotate/tilt disabled). */
  rotateTiltEnabled?: boolean;
  gestureHandling?: "cooperative" | "greedy" | "none" | "auto";
  clickableIcons?: boolean;
  renderingType?: "RASTER" | "VECTOR";
  children?: ReactNode;
}

function MapBridge({ mapRef, onMapReady }: Pick<GoogleMapViewProps, "mapRef" | "onMapReady">) {
  const map = useMap();
  useEffect(() => {
    if (!map) return undefined;
    if (mapRef) mapRef.current = map;
    onMapReady?.(map);
    return () => {
      if (mapRef && mapRef.current === map) mapRef.current = null;
    };
    // `onMapReady` is intentionally read once per map instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, mapRef]);
  return null;
}

export function MapUnavailable({ className, description }: { className?: string; description?: string }) {
  return (
    <div className={cn("grid size-full place-items-center bg-surface-sunken p-4", className)}>
      <EmptyState
        className="max-w-md"
        icon={<MapPinOff className="size-5 text-primary" />}
        title="Map unavailable"
        description={description ?? "Set VITE_GOOGLE_MAPS_API_KEY to enable Google Maps."}
      />
    </div>
  );
}

/** Google Maps surface that follows the active theme mode and degrades without an API key. */
export function GoogleMapView({
  className,
  style,
  defaultCenter,
  defaultZoom,
  defaultBounds,
  mapRef,
  onMapReady,
  onClick,
  onDragstart,
  onDragend,
  onIdle,
  zoomControl = true,
  rotateTiltEnabled = true,
  gestureHandling = "cooperative",
  clickableIcons = false,
  renderingType,
  children,
}: GoogleMapViewProps) {
  const { activeTheme } = useTheme();
  const [loadError, setLoadError] = useState<string | null>(null);
  const fallbackCenter = useMemo(
    () => ({ lat: env.VITE_MAP_DEFAULT_LATITUDE, lng: env.VITE_MAP_DEFAULT_LONGITUDE }),
    [],
  );

  useEffect(() => {
    // Google reports invalid or restricted keys through a global callback, not an API error.
    window.gm_authFailure = () => {
      setLoadError("Google Maps rejected the API key. Check its HTTP referrer and API restrictions.");
    };
    return () => {
      delete window.gm_authFailure;
    };
  }, []);

  if (!googleMapsConfigured) return <MapUnavailable className={className} />;
  if (loadError) return <MapUnavailable className={className} description={loadError} />;

  return (
    <APIProvider
      apiKey={googleMapsApiKey}
      libraries={["marker"]}
      onError={() => setLoadError("Google Maps could not be loaded. Check your connection and API key.")}
    >
      <div className={cn("relative size-full", className)} style={style}>
        <Map
          mapId={googleMapsMapId}
          colorScheme={activeTheme.mode === "dark" ? ColorScheme.DARK : ColorScheme.LIGHT}
          {...(defaultBounds
            ? { defaultBounds }
            : { defaultCenter: defaultCenter ?? fallbackCenter, defaultZoom: defaultZoom ?? env.VITE_MAP_DEFAULT_ZOOM })}
          gestureHandling={gestureHandling}
          zoomControl={zoomControl}
          headingInteractionEnabled={rotateTiltEnabled}
          tiltInteractionEnabled={rotateTiltEnabled}
          clickableIcons={clickableIcons}
          {...(renderingType
            ? { renderingType: renderingType as google.maps.RenderingType }
            : {})}
          disableDefaultUI
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={false}
          cameraControl={false}
          onClick={onClick}
          onDragstart={onDragstart}
          onDragend={onDragend}
          onIdle={onIdle}
          style={{ width: "100%", height: "100%" }}
        >
          <MapBridge mapRef={mapRef} onMapReady={onMapReady} />
          {children}
        </Map>
      </div>
    </APIProvider>
  );
}
