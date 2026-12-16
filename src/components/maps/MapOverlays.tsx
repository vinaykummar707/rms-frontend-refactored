import { memo, useMemo, type CSSProperties, type ReactNode } from "react";
import { AdvancedMarker, Polyline } from "@vis.gl/react-google-maps";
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
