import { Map as MapLibreMap, setWorkerUrl } from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import type { Coordinates } from "./coordinates";

setWorkerUrl(mapWorkerUrl);

const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const SNAPSHOT_WIDTH = 320;
const SNAPSHOT_HEIGHT = 136;
const SNAPSHOT_ZOOM = 15.5;
const RENDER_TIMEOUT_MS = 6000;
const MAX_CACHE_ENTRIES = 500;

interface QueueJob {
  key: string;
  coordinates: Coordinates;
  resolvers: Array<(dataUrl: string | null) => void>;
}

const snapshotCache = new Map<string, string>();
const pendingJobs = new Map<string, QueueJob>();
const jobQueue: QueueJob[] = [];

let sharedMap: MapLibreMap | null = null;
let sharedContainer: HTMLDivElement | null = null;
let isProcessing = false;
let activeConsumers = 0;

export function getSnapshotCacheKey(coordinates: Coordinates): string {
  return `${coordinates.latitude.toFixed(6)},${coordinates.longitude.toFixed(6)}`;
}

export function getCachedMapSnapshot(coordinates: Coordinates): string | null {
  return snapshotCache.get(getSnapshotCacheKey(coordinates)) ?? null;
}

function setCachedSnapshot(key: string, dataUrl: string) {
  if (snapshotCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = snapshotCache.keys().next().value;
    if (oldest !== undefined) snapshotCache.delete(oldest);
  }
  snapshotCache.set(key, dataUrl);
}

function ensureSharedMap(): MapLibreMap | null {
  if (typeof document === "undefined" || typeof window === "undefined") return null;
  if (sharedMap) return sharedMap;

  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.style.position = "fixed";
  container.style.left = "-9999px";
  container.style.top = "-9999px";
  container.style.width = `${SNAPSHOT_WIDTH}px`;
  container.style.height = `${SNAPSHOT_HEIGHT}px`;
  container.style.pointerEvents = "none";
  container.style.opacity = "0";
  document.body.appendChild(container);
  sharedContainer = container;

  sharedMap = new MapLibreMap({
    container,
    style: OPENFREEMAP_STYLE,
    interactive: false,
    canvasContextAttributes: { preserveDrawingBuffer: true },
    attributionControl: false,
    fadeDuration: 0,
  });

  return sharedMap;
}

function disposeSharedMapIfIdle() {
  if (activeConsumers > 0 || jobQueue.length > 0 || isProcessing) return;
  if (sharedMap) {
    sharedMap.remove();
    sharedMap = null;
  }
  if (sharedContainer) {
    sharedContainer.remove();
    sharedContainer = null;
  }
}

export function retainMapSnapshotter(): () => void {
  activeConsumers += 1;
  return () => {
    activeConsumers = Math.max(0, activeConsumers - 1);
    if (activeConsumers === 0) {
      window.setTimeout(disposeSharedMapIfIdle, 1000);
    }
  };
}

function renderJobWithMap(map: MapLibreMap, job: QueueJob): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      map.off("idle", handleIdle);
      map.off("error", handleError);
      resolve(result);
    };

    const handleIdle = () => {
      try {
        const dataUrl = map.getCanvas().toDataURL("image/png");
        finish(dataUrl && dataUrl.length > 100 ? dataUrl : null);
      } catch {
        finish(null);
      }
    };

    const handleError = () => {
      // Allow tile retries until idle or timeout; only fail on fatal map load error if not loaded.
      if (!map.loaded()) {
        finish(null);
      }
    };

    const timer = window.setTimeout(() => finish(null), RENDER_TIMEOUT_MS);

    map.once("idle", handleIdle);
    map.on("error", handleError);

    try {
      map.jumpTo({
        center: [job.coordinates.longitude, job.coordinates.latitude],
        zoom: SNAPSHOT_ZOOM,
      });
    } catch {
      finish(null);
    }
  });
}

async function processQueue() {
  if (isProcessing) return;
  isProcessing = true;

  try {
    const map = ensureSharedMap();
    if (!map) {
      while (jobQueue.length > 0) {
        const job = jobQueue.shift()!;
        pendingJobs.delete(job.key);
        job.resolvers.forEach((r) => r(null));
      }
      return;
    }

    if (!map.isStyleLoaded()) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, RENDER_TIMEOUT_MS);
        map.once("load", () => {
          window.clearTimeout(timer);
          resolve();
        });
      });
    }

    while (jobQueue.length > 0) {
      const job = jobQueue.shift()!;
      const cached = snapshotCache.get(job.key);
      if (cached) {
        pendingJobs.delete(job.key);
        job.resolvers.forEach((r) => r(cached));
        continue;
      }

      const dataUrl = await renderJobWithMap(map, job);
      if (dataUrl) {
        setCachedSnapshot(job.key, dataUrl);
      }
      pendingJobs.delete(job.key);
      job.resolvers.forEach((r) => r(dataUrl));
    }
  } finally {
    isProcessing = false;
    if (activeConsumers === 0) {
      disposeSharedMapIfIdle();
    }
  }
}

/**
 * Queues a static PNG snapshot of the OpenFreeMap view centered on `coordinates`
 * using a single shared offscreen MapLibre instance.
 */
export function requestMapSnapshot(coordinates: Coordinates): Promise<string | null> {
  const key = getSnapshotCacheKey(coordinates);
  const cached = snapshotCache.get(key);
  if (cached) return Promise.resolve(cached);

  const existing = pendingJobs.get(key);
  if (existing) {
    return new Promise((resolve) => existing.resolvers.push(resolve));
  }

  return new Promise((resolve) => {
    const job: QueueJob = {
      key,
      coordinates,
      resolvers: [resolve],
    };
    pendingJobs.set(key, job);
    jobQueue.push(job);
    void processQueue();
  });
}
