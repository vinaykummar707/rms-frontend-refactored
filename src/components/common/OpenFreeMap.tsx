import type { ComponentProps } from "react";
import { setWorkerUrl } from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import Map from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl(mapWorkerUrl);

export function OpenFreeMap(props: Omit<ComponentProps<typeof Map>, "mapStyle">) {
  return <Map {...props} mapStyle="https://tiles.openfreemap.org/styles/liberty" />;
}
