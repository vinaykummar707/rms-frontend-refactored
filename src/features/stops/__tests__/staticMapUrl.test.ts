import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/config/env", () => ({ env: { VITE_GOOGLE_MAPS_API_KEY: "static-key" } }));

import { env } from "@/config/env";
import { buildStaticMapUrl } from "../utils/staticMapUrl";

afterEach(() => {
  env.VITE_GOOGLE_MAPS_API_KEY = "static-key";
});

describe("Maps Static API thumbnails", () => {
  it("builds a normalized, retina thumbnail URL", () => {
    const url = new URL(buildStaticMapUrl({ latitude: 12.9715987, longitude: 77.5945627 })!);
    expect(url.origin + url.pathname).toBe("https://maps.googleapis.com/maps/api/staticmap");
    expect(url.searchParams.get("center")).toBe("12.971599,77.594563");
    expect(url.searchParams.get("size")).toBe("164x68");
    expect(url.searchParams.get("scale")).toBe("2");
    expect(url.searchParams.get("key")).toBe("static-key");
  });

  it("returns null without an API key so the preview falls back to the interactive map", () => {
    env.VITE_GOOGLE_MAPS_API_KEY = "";
    expect(buildStaticMapUrl({ latitude: 1, longitude: 2 })).toBeNull();
  });
});
