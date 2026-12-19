import { memo, useEffect, useMemo, type CSSProperties, type ReactNode } from "react";
import { AdvancedMarker, Polyline, useMap } from "@vis.gl/react-google-maps";
import type { GeoPosition } from "@/features/routes/utils/geoMath";

const DASH_SYMBOL: google.maps.Symbol = { path: "M 0,-1 0,1", strokeOpacity: 1, scale: 2 };

interface MapPolylineProps {
  /** `[lng, lat]` positions, matching GeoJSON line strings. */
  positions: readonly GeoPosition[];
  color: string;
  weight?: number;
  opacity?: number;
  dashed?: boolean;
  clickable?: boolean;
  zIndex?: number;
  onClick?: (event: google.maps.MapMouseEvent) => void;
}

/** Solid or dashed polyline. Dashes use repeated symbols because Google has no dash-array. */
export const MapPolyline = memo(function MapPolyline({
  positions,
  color,
  weight = 4,
  opacity = 1,
  dashed = false,
  clickable = false,
  zIndex,
  onClick,
}: MapPolylineProps) {
  const path = useMemo(() => positions.map(([lng, lat]) => ({ lat, lng })), [positions]);
  const icons = useMemo<google.maps.IconSequence[] | undefined>(
    () => dashed
      ? [{
        icon: { ...DASH_SYMBOL, strokeColor: color, strokeOpacity: opacity, scale: Math.max(2, weight / 2) },
        offset: "0",
        repeat: `${Math.max(10, weight * 4)}px`,
      }]
      : undefined,
    [color, dashed, opacity, weight],
  );
  if (path.length < 2) return null;
  return (
    <Polyline
      path={path}
      strokeColor={color}
      strokeWeight={weight}
      strokeOpacity={dashed ? 0 : opacity}
      icons={icons}
      clickable={clickable}
      geodesic={false}
      zIndex={zIndex}
      onClick={onClick}
    />
  );
});

interface MapMarkerProps {
  position: google.maps.LatLngLiteral;
  /** Which point of the content sits on `position`. */
  anchor?: "center" | "bottom";
  zIndex?: number;
  title?: string;
  draggable?: boolean;
  clickable?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
  onDrag?: (position: google.maps.LatLngLiteral) => void;
  onDragEnd?: (position: google.maps.LatLngLiteral) => void;
  children?: ReactNode;
}

/** Advanced marker that renders arbitrary React content, anchored like MapLibre's `<Marker>`. */
export function MapMarker({
  position,
  anchor = "center",
  zIndex,
  title,
  draggable,
  clickable,
  className,
  style,
  onClick,
  onDrag,
  onDragEnd,
  children,
}: MapMarkerProps) {
  return (
    <AdvancedMarker
      position={position}
      zIndex={zIndex}
      title={title}
      draggable={draggable}
      clickable={clickable ?? Boolean(onClick)}
      anchorLeft="-50%"
      anchorTop={anchor === "center" ? "-50%" : "-100%"}
      className={className}
      style={style}
      onClick={onClick ? () => onClick() : undefined}
      onDrag={onDrag ? (event) => event.latLng && onDrag(event.latLng.toJSON()) : undefined}
      onDragEnd={onDragEnd ? (event) => event.latLng && onDragEnd(event.latLng.toJSON()) : undefined}
    >
      {children}
    </AdvancedMarker>
  );
}

interface MapDotProps {
  position: google.maps.LatLngLiteral;
  color: string;
  borderColor: string;
  size?: number;
  zIndex?: number;
}

/** Small circular point marker for stops and GPS packets. */
export const MapDot = memo(function MapDot({ position, color, borderColor, size = 10, zIndex }: MapDotProps) {
  return (
    <MapMarker position={position} zIndex={zIndex} clickable={false}>
      <span
        aria-hidden="true"
        className="block rounded-full"
        style={{
          width: size,
          height: size,
          backgroundColor: color,
          border: `2px solid ${borderColor}`,
          boxSizing: "content-box",
        }}
      />
    </MapMarker>
  );
});

export interface MapCircleProps {
  center: google.maps.LatLngLiteral;
  radiusMeters: number;
  strokeColor: string;
  fillColor?: string;
  strokeOpacity?: number;
  fillOpacity?: number;
  strokeWeight?: number;
  zIndex?: number;
}

/** Geographic circle overlay for PAS trigger zones and depot geofences. */
export const MapCircle = memo(function MapCircle({
  center,
  radiusMeters,
  strokeColor,
  fillColor,
  strokeOpacity = 0.75,
  fillOpacity = 0.14,
  strokeWeight = 1.5,
  zIndex = 2,
}: MapCircleProps) {
  const map = useMap();

  useEffect(() => {
    if (!map || !Number.isFinite(radiusMeters) || radiusMeters <= 0) {
      return undefined;
    }
    const circle = new google.maps.Circle({
      map,
      center,
      radius: radiusMeters,
      strokeColor,
      fillColor: fillColor ?? strokeColor,
      strokeOpacity,
      fillOpacity,
      strokeWeight,
      clickable: false,
      zIndex,
    });
    return () => {
      circle.setMap(null);
    };
  }, [
    center,
    fillColor,
    fillOpacity,
    map,
    radiusMeters,
    strokeColor,
    strokeOpacity,
    strokeWeight,
    zIndex,
  ]);

  return null;
});

/** Live Google Traffic overlay controlled declaratively. */
export const MapTrafficLayer = memo(function MapTrafficLayer({
  enabled,
}: {
  enabled: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !enabled) return undefined;
    const layer = new google.maps.TrafficLayer();
    layer.setMap(map);
    return () => {
      layer.setMap(null);
    };
  }, [enabled, map]);

  return null;
});

export interface MapPolylineSegment {
  id: string;
  positions: readonly GeoPosition[];
  color: string;
  weight?: number;
  opacity?: number;
  zIndex?: number;
}

/** Renders a multi-segment color-coded trail (e.g. speed-banded GPS breadcrumbs). */
export const MapSegmentedPolyline = memo(function MapSegmentedPolyline({
  segments,
  defaultWeight = 4.5,
  defaultOpacity = 0.9,
}: {
  segments: readonly MapPolylineSegment[];
  defaultWeight?: number;
  defaultOpacity?: number;
}) {
  return (
    <>
      {segments.map((seg) => (
        <MapPolyline
          key={seg.id}
          positions={seg.positions}
          color={seg.color}
          weight={seg.weight ?? defaultWeight}
          opacity={seg.opacity ?? defaultOpacity}
          zIndex={seg.zIndex}
        />
      ))}
    </>
  );
});

export interface MapPolygonProps {
  paths: readonly google.maps.LatLngLiteral[];
  strokeColor: string;
  fillColor?: string;
  strokeOpacity?: number;
  fillOpacity?: number;
  strokeWeight?: number;
  clickable?: boolean;
  zIndex?: number;
  onClick?: () => void;
}

/** Geographic polygon overlay for Region & Depot territory geofences. */
export const MapPolygon = memo(function MapPolygon({
  paths,
  strokeColor,
  fillColor,
  strokeOpacity = 0.85,
  fillOpacity = 0.12,
  strokeWeight = 2,
  clickable = false,
  zIndex = 1,
  onClick,
}: MapPolygonProps) {
  const map = useMap();

  useEffect(() => {
    if (!map || paths.length < 3) return undefined;
    const polygon = new google.maps.Polygon({
      map,
      paths: paths as google.maps.LatLngLiteral[],
      strokeColor,
      fillColor: fillColor ?? strokeColor,
      strokeOpacity,
      fillOpacity,
      strokeWeight,
      clickable: clickable || Boolean(onClick),
      zIndex,
    });
    const listener = onClick ? polygon.addListener("click", onClick) : null;
    return () => {
      listener?.remove();
      polygon.setMap(null);
    };
  }, [
    clickable,
    fillColor,
    fillOpacity,
    map,
    onClick,
    paths,
    strokeColor,
    strokeOpacity,
    strokeWeight,
    zIndex,
  ]);

  return null;
});
