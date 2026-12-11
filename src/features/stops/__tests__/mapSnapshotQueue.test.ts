import { describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url", () => ({
  default: "mock-worker.js",
}));
vi.mock("maplibre-gl", () => ({
  Map: vi.fn(),
  setWorkerUrl: vi.fn(),
}));

import {
  getCachedMapSnapshot,
  getSnapshotCacheKey,
  requestMapSnapshot,
} from "../utils/mapSnapshotQueue";

describe("OpenFreeMap snapshot queue", () => {
  it("normalizes coordinate cache keys to 6 decimal places", () => {
    expect(getSnapshotCacheKey({ latitude: 12.9715987, longitude: 77.5945627 })).toBe(
      "12.971599,77.594563",
    );
    expect(getCachedMapSnapshot({ latitude: 12.9715987, longitude: 77.5945627 })).toBeNull();
  });

  it("returns null gracefully when no DOM/WebGL environment is available", async () => {
    const result = await requestMapSnapshot({ latitude: 12.9716, longitude: 77.5946 });
    expect(result).toBeNull();
  });
});
