import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useTheme } from "@/hooks/use-theme";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Compass, LocateFixed, MapPin } from "lucide-react";
import type { KioskStopPoint, KioskStopStatus } from "../types/kiosk.types";
import { isValidCoord } from "../utils/kioskRouteBuilder";

export interface KioskRouteMapProps {
  stops: KioskStopPoint[];
  stopStatuses: KioskStopStatus[];
  busPosition: [number, number] | null;
  currentSegmentIndex: number;
  segmentProgress: number;
  routeNumber: string;
  className?: string;
}

function readThemeCssColors() {
  const style = getComputedStyle(document.documentElement);
  const get = (v: string, fallback: string) =>
    style.getPropertyValue(v).trim() || fallback;
  return {
    primary: get("--primary", "#2563eb"),
    primaryFg: get("--primary-foreground", "#ffffff"),
    success: get("--success", "#16a34a"),
    warning: get("--warning", "#eab308"),
    muted: get("--muted-foreground", "#64748b"),
    border: get("--border", "#cbd5e1"),
    card: get("--card", "#ffffff"),
    foreground: get("--foreground", "#0f172a"),
  };
}

export function KioskRouteMap({
  stops,
  stopStatuses,
  busPosition,
  currentSegmentIndex,
  segmentProgress,
  routeNumber,
  className = "",
}: KioskRouteMapProps) {
  const { theme, activeTheme } = useTheme();
  const isDark = activeTheme.mode === "dark";
  const [followBus, setFollowBus] = useState(true);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const busMarkerRef = useRef<L.Marker | null>(null);

  const coordStops = useMemo(
    () => stops.filter((s) => isValidCoord(s.latitude, s.longitude)),
    [stops]
  );

  const hasMapCoords = coordStops.length >= 2;

  // Initialize Leaflet map when GPS coordinates are available
  useEffect(() => {
    if (!hasMapCoords || !mapContainerRef.current) return;
    if (mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      attributionControl: false,
    });
    mapRef.current = map;
    routeLayerRef.current = L.layerGroup().addTo(map);

    const bounds = L.latLngBounds(
      coordStops.map((s) => [s.latitude as number, s.longitude as number])
    );
    map.fitBounds(bounds, { padding: [36, 36] });

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(mapContainerRef.current);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      routeLayerRef.current = null;
      busMarkerRef.current = null;
    };
  }, [hasMapCoords]);

  // Sync tile layer with active light/dark theme
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasMapCoords) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const tileUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    tileLayerRef.current = L.tileLayer(tileUrl, {
      maxZoom: 19,
    }).addTo(map);

    const tilePane = map.getPane("tilePane");
    if (tilePane) {
      tilePane.style.filter = isDark
        ? "invert(100%) hue-rotate(180deg) brightness(92%) contrast(90%)"
        : "none";
    }
  }, [isDark, hasMapCoords, theme]);

  // Draw route polyline & stop markers using active theme CSS variables
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer || !hasMapCoords) return;

    layer.clearLayers();
    const colors = readThemeCssColors();

    const allPoints: [number, number][] = coordStops.map((s) => [
      s.latitude as number,
      s.longitude as number,
    ]);

    // Base route polyline
    L.polyline(allPoints, {
      color: colors.muted,
      weight: 4,
      opacity: 0.45,
      dashArray: "6 6",
    }).addTo(layer);

    // Covered route polyline up to busPosition
    const coveredPoints: [number, number][] = [];
    for (let i = 0; i <= currentSegmentIndex && i < stops.length; i++) {
      const s = stops[i];
      if (
        typeof s.latitude === "number" &&
        typeof s.longitude === "number" &&
        isValidCoord(s.latitude, s.longitude)
      ) {
        coveredPoints.push([s.latitude, s.longitude]);
      }
    }
    if (busPosition) {
      coveredPoints.push(busPosition);
    }
    if (coveredPoints.length >= 2) {
      L.polyline(coveredPoints, {
        color: colors.primary,
        weight: 5,
        opacity: 0.95,
      }).addTo(layer);
    }

    // Stop markers
    stops.forEach((stop, idx) => {
      if (
        typeof stop.latitude !== "number" ||
        typeof stop.longitude !== "number" ||
        !isValidCoord(stop.latitude, stop.longitude)
      ) {
        return;
      }
      const status = stopStatuses[idx] || "upcoming";
      let fill = colors.card;
      let stroke = colors.muted;
      let radius = 6;

      if (status === "passed") {
        fill = colors.success;
        stroke = colors.success;
      } else if (status === "current") {
        fill = colors.primary;
        stroke = colors.foreground;
        radius = 8;
      } else if (status === "arriving") {
        fill = colors.warning;
        stroke = colors.foreground;
        radius = 8;
      } else if (status === "next") {
        fill = colors.primary;
        stroke = colors.primary;
        radius = 7;
      }

      const marker = L.circleMarker([stop.latitude, stop.longitude], {
        radius,
        color: stroke,
        weight: 2.5,
        fillColor: fill,
        fillOpacity: 1,
      });

      marker.bindTooltip(
        `<div style="font-weight:600;">${stop.name}</div><div style="font-size:11px;opacity:0.8;">${stop.role.toUpperCase()} • ${stop.cumulativeDistanceKm} km</div>`,
        { direction: "top", offset: [0, -6] }
      );
      marker.addTo(layer);
    });
  }, [hasMapCoords, coordStops, stops, stopStatuses, currentSegmentIndex, busPosition, theme]);

  // Update animated bus marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasMapCoords || !busPosition) return;

    const colors = readThemeCssColors();
    const busIcon = L.divIcon({
      className: "kiosk-bus-marker",
      html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:${colors.primary};color:${colors.primaryFg};border:2.5px solid ${colors.card};box-shadow:0 4px 12px rgba(0,0,0,0.45);font-size:10px;font-weight:800;letter-spacing:-0.02em;">BUS</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    });

    if (!busMarkerRef.current) {
      busMarkerRef.current = L.marker(busPosition, {
        icon: busIcon,
        zIndexOffset: 1000,
      }).addTo(map);
    } else {
      busMarkerRef.current.setLatLng(busPosition);
      busMarkerRef.current.setIcon(busIcon);
    }

    if (followBus) {
      map.panTo(busPosition, { animate: true, duration: 0.25 });
    }
  }, [hasMapCoords, busPosition, followBus, theme]);

  // Fit bounds when route stops change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasMapCoords) return;
    const bounds = L.latLngBounds(
      coordStops.map((s) => [s.latitude as number, s.longitude as number])
    );
    map.fitBounds(bounds, { padding: [36, 36] });
  }, [hasMapCoords, coordStops]);

  if (!hasMapCoords) {
    return (
      <div
        className={`relative flex h-full w-full flex-col justify-between rounded-2xl border border-border bg-surface-sunken p-5 overflow-hidden ${className}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="size-5 text-primary" />
            <span className="text-base font-bold text-foreground">
              ROUTE MAP ({routeNumber})
            </span>
          </div>
          <Badge variant="outline" className="text-xs font-bold">
            SCHEMATIC VIEW
          </Badge>
        </div>

        <div className="my-auto py-4 overflow-hidden">
          <div className="relative flex items-center justify-between gap-2 px-4">
            <div className="absolute left-8 right-8 top-1/2 -translate-y-1/2 h-2 rounded-full bg-border" />
            {stops.map((stop, idx) => {
              const status = stopStatuses[idx] || "upcoming";
              const isActive = status === "current" || status === "arriving";
              const isPassed = status === "passed";
              return (
                <div
                  key={stop.id}
                  className="relative z-10 flex flex-col items-center gap-2 flex-1 min-w-0 text-center"
                >
                  <div
                    className={`flex size-10 items-center justify-center rounded-full border-2 text-base font-black transition-transform ${
                      isActive
                        ? "scale-110 border-primary bg-primary text-primary-foreground shadow-sm"
                        : isPassed
                          ? "border-success bg-success text-success-foreground"
                          : status === "next"
                            ? "border-primary bg-brand-subtle text-brand-subtle-foreground"
                            : "border-border bg-card text-muted-foreground"
                    }`}
                  >
                    {idx + 1}
                  </div>
                  <span className="text-sm sm:text-base font-extrabold text-foreground truncate max-w-full px-1">
                    {stop.name}
                  </span>
                  <span className="text-xs text-muted-foreground font-mono font-bold">
                    {stop.cumulativeDistanceKm.toFixed(1)} KM
                  </span>
                </div>
              );
            })}
          </div>
          {stops.length >= 2 && (
            <div className="mt-5 text-center text-sm font-bold text-muted-foreground">
              LEG {Math.min(currentSegmentIndex + 1, stops.length - 1)} OF{" "}
              {stops.length - 1} • {Math.round(segmentProgress * 100)}%
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative h-full w-full overflow-hidden rounded-2xl border border-border bg-surface-sunken ${className}`}
    >
      <div ref={mapContainerRef} className="h-full w-full" />

      <div className="pointer-events-none absolute top-3 left-3 z-[400] flex items-center gap-2">
        <Badge variant="secondary" className="bg-card/90 backdrop-blur-sm border border-border">
          <MapPin className="size-3 text-primary mr-1" />
          Live GPS Route Map
        </Badge>
      </div>

      <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5">
        <Button
          type="button"
          size="xs"
          variant={followBus ? "default" : "secondary"}
          onClick={() => setFollowBus((v) => !v)}
          className="shadow-sm"
        >
          <LocateFixed className="size-3.5" data-icon="inline-start" />
          <span>{followBus ? "Following Bus" : "Free Pan"}</span>
        </Button>
      </div>
    </div>
  );
}
