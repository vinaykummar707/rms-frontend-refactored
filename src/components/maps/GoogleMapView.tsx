import {
  Component,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
} from "react";
import {
  APILoadingStatus,
  APIProvider,
  ColorScheme,
  Map,
  useApiLoadingStatus,
  useMap,
  type MapEvent,
  type MapMouseEvent,
} from "@vis.gl/react-google-maps";
import { Layers, MapPinOff, TrafficCone } from "lucide-react";
import { cn } from "cn";
import { EmptyState } from "@/components/common/StateFeedback";
import { MapTrafficLayer } from "@/components/maps/MapOverlays";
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
  onMapError?: (message: string) => void;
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
  /** Renders compact Satellite & Live Traffic toggles in the top-right corner. */
  showLayerControls?: boolean;
  defaultMapType?: "roadmap" | "hybrid";
  defaultShowTraffic?: boolean;
  children?: ReactNode;
}

const QUOTA_OR_AUTH_MESSAGE =
  "Google Maps quota reached or API key restricted. Map tiles are temporarily unavailable.";

let globalMapError: string | null = null;
const mapErrorListeners = new Set<() => void>();

function reportGlobalMapError(message: string) {
  if (globalMapError === message) return;
  globalMapError = message;
  mapErrorListeners.forEach((listener) => listener());
}

function subscribeToMapError(listener: () => void) {
  mapErrorListeners.add(listener);
  return () => {
    mapErrorListeners.delete(listener);
  };
}

function getGlobalMapErrorSnapshot() {
  return globalMapError;
}

function ensureGlobalAuthFailureHook() {
  if (typeof window === "undefined") return;
  const existing = window.gm_authFailure as ((() => void) & { __rmsHooked?: boolean }) | undefined;
  if (existing?.__rmsHooked) return;
  const handler = () => {
    reportGlobalMapError(QUOTA_OR_AUTH_MESSAGE);
  };
  handler.__rmsHooked = true;
  window.gm_authFailure = handler;
}

class MapRenderErrorBoundary extends Component<
  {
    className?: string;
    onErrorMessage?: (message: string) => void;
    children: ReactNode;
  },
  { errorMessage: string | null }
> {
  state: { errorMessage: string | null } = { errorMessage: null };

  static getDerivedStateFromError(): { errorMessage: string } {
    return { errorMessage: QUOTA_OR_AUTH_MESSAGE };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn("GoogleMapView render fallback triggered:", error, info.componentStack);
    reportGlobalMapError(QUOTA_OR_AUTH_MESSAGE);
    this.props.onErrorMessage?.(QUOTA_OR_AUTH_MESSAGE);
  }

  render() {
    if (this.state.errorMessage) {
      return <MapUnavailable className={this.props.className} description={this.state.errorMessage} />;
    }
    return this.props.children;
  }
}

function MapStatusWatcher({ onFailure }: { onFailure: (message: string) => void }) {
  const status = useApiLoadingStatus();
  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
      reportGlobalMapError(QUOTA_OR_AUTH_MESSAGE);
      onFailure(QUOTA_OR_AUTH_MESSAGE);
    }
  }, [status, onFailure]);
  return null;
}

function MapBridge({
  mapRef,
  onMapReady,
  onMapError,
}: Pick<GoogleMapViewProps, "mapRef" | "onMapReady" | "onMapError">) {
  const map = useMap();
  useEffect(() => {
    if (!map) return undefined;
    try {
      if (mapRef) mapRef.current = map;
      onMapReady?.(map);
    } catch (error) {
      console.warn("GoogleMapView initialization error:", error);
      reportGlobalMapError(QUOTA_OR_AUTH_MESSAGE);
      onMapError?.(QUOTA_OR_AUTH_MESSAGE);
    }
    return () => {
      if (mapRef && mapRef.current === map) mapRef.current = null;
    };
    // `onMapReady` and `onMapError` are intentionally read once per map instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, mapRef]);
  return null;
}

function MapLayerSync({ mapType }: { mapType: "roadmap" | "hybrid" }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(mapType);
  }, [map, mapType]);
  return null;
}

export function MapUnavailable({ className, description }: { className?: string; description?: string }) {
  return (
    <div className={cn("grid size-full place-items-center bg-surface-sunken p-4", className)}>
      <EmptyState
        className="max-w-md"
        icon={<MapPinOff className="size-5 text-muted-foreground" />}
        title="Map unavailable"
        description={description ?? "Set VITE_GOOGLE_MAPS_API_KEY to enable Google Maps."}
      />
    </div>
  );
}

/** Google Maps surface that follows the active theme mode and degrades gracefully on quota/key errors. */
export function GoogleMapView({
  className,
  style,
  defaultCenter,
  defaultZoom,
  defaultBounds,
  mapRef,
  onMapReady,
  onMapError,
  onClick,
  onDragstart,
  onDragend,
  onIdle,
  zoomControl = true,
  rotateTiltEnabled = true,
  gestureHandling = "cooperative",
  clickableIcons = false,
  renderingType,
  showLayerControls = true,
  defaultMapType = "roadmap",
  defaultShowTraffic = false,
  children,
}: GoogleMapViewProps) {
  const { activeTheme } = useTheme();
  const [mapType, setMapType] = useState<"roadmap" | "hybrid">(defaultMapType);
  const [showTraffic, setShowTraffic] = useState<boolean>(defaultShowTraffic);
  const loadError = useSyncExternalStore(subscribeToMapError, getGlobalMapErrorSnapshot);
  const fallbackCenter = useMemo(
    () => ({ lat: env.VITE_MAP_DEFAULT_LATITUDE, lng: env.VITE_MAP_DEFAULT_LONGITUDE }),
    [],
  );

  useEffect(() => {
    ensureGlobalAuthFailureHook();
  }, []);

  useEffect(() => {
    if (loadError) {
      onMapError?.(loadError);
    }
  }, [loadError, onMapError]);

  if (!googleMapsConfigured) return <MapUnavailable className={className} />;
  if (loadError) return <MapUnavailable className={className} description={loadError} />;

  return (
    <MapRenderErrorBoundary className={className} onErrorMessage={onMapError}>
      <APIProvider
        apiKey={googleMapsApiKey}
        libraries={["marker"]}
        onError={() => {
          reportGlobalMapError(
            "Google Maps could not be loaded. Check your connection, billing/quota, and API key.",
          );
        }}
      >
        <MapStatusWatcher onFailure={reportGlobalMapError} />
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
            <MapBridge mapRef={mapRef} onMapReady={onMapReady} onMapError={onMapError} />
            <MapLayerSync mapType={mapType} />
            <MapTrafficLayer enabled={showTraffic} />
            {children}
          </Map>

          {showLayerControls && (
            <div
              role="group"
              aria-label="Map layer controls"
              className="pointer-events-auto absolute top-2.5 right-2.5 z-20 flex items-center gap-0.5 rounded-lg border border-border/80 bg-card/95 p-0.5 shadow-elevated backdrop-blur-xs"
            >
              <button
                type="button"
                aria-pressed={mapType === "hybrid"}
                onClick={() =>
                  setMapType((prev) => (prev === "roadmap" ? "hybrid" : "roadmap"))
                }
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                  mapType === "hybrid"
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                )}
                title={mapType === "hybrid" ? "Switch to Road Map" : "Switch to Satellite View"}
              >
                <Layers className="size-3" />
                <span>Satellite</span>
              </button>
              <button
                type="button"
                aria-pressed={showTraffic}
                onClick={() => setShowTraffic((prev) => !prev)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors",
                  showTraffic
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                )}
                title={showTraffic ? "Hide Live Traffic" : "Show Live Google Traffic"}
              >
                <TrafficCone className="size-3" />
                <span>Traffic</span>
              </button>
            </div>
          )}
        </div>
      </APIProvider>
    </MapRenderErrorBoundary>
  );
}
