import { describe, it, expect, vi, afterEach } from "vitest";
import { env } from "@/config/env";
import {
  formatCoordinate,
  isValidCoordinates,
  parseCoordinatePair,
} from "../utils/coordinates";
import { resolveAddress, searchAddresses } from "../services/addressSearchService";
import { getCurrentLocation } from "../utils/geolocation";

const originalKey = env.VITE_GOOGLE_MAPS_API_KEY;

afterEach(() => {
  env.VITE_GOOGLE_MAPS_API_KEY = originalKey;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Stop coordinate validation & parsing", () => {
  it("validates coordinate ranges accurately including zero", () => {
    expect(isValidCoordinates({ latitude: 12.971598, longitude: 77.594566 })).toBe(true);
    expect(isValidCoordinates({ latitude: 0, longitude: 0 })).toBe(true);
    expect(isValidCoordinates({ latitude: -90, longitude: 180 })).toBe(true);
    expect(isValidCoordinates({ latitude: 90.01, longitude: 77 })).toBe(false);
    expect(isValidCoordinates({ latitude: 12, longitude: -180.5 })).toBe(false);
    expect(isValidCoordinates({ latitude: Number.NaN, longitude: 77 })).toBe(false);
  });

  it("parses coordinate strings safely without treating empty strings as zero", () => {
    expect(parseCoordinatePair("", "")).toBeNull();
    expect(parseCoordinatePair("12.97", "")).toBeNull();
    expect(parseCoordinatePair("0x0", "0")).toBeNull();
    expect(parseCoordinatePair(1e-8, 0)).toEqual({ latitude: 1e-8, longitude: 0 });
    expect(parseCoordinatePair("abc", "77.5")).toBeNull();
    expect(parseCoordinatePair("95", "77.5")).toBeNull();
    expect(parseCoordinatePair("0", "0")).toEqual({
      latitude: 0,
      longitude: 0,
    });
    expect(parseCoordinatePair("12.971598", "77.594566")).toEqual({
      latitude: 12.971598,
      longitude: 77.594566,
    });
  });

  it("preserves six decimal places when formatting coordinates", () => {
    expect(formatCoordinate(12.9716)).toBe("12.971600");
    expect(formatCoordinate(77.5945664)).toBe("77.594566");
  });
});

describe("Google Places address search service", () => {
  it("returns empty array for queries shorter than 3 characters without calling fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await searchAddresses("ba", "session")).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("throws descriptive error when the Google Maps API key is missing", async () => {
    env.VITE_GOOGLE_MAPS_API_KEY = "";
    await expect(searchAddresses("Majestic Bengaluru", "session")).rejects.toThrow(
      "Address search is not configured."
    );
  });

  it("restricts by country, sends the session token and signal, and de-duplicates suggestions", async () => {
    env.VITE_GOOGLE_MAPS_API_KEY = "test-key";
    const signal = new AbortController().signal;
    const prediction = { placePrediction: { placeId: "a", text: { text: "Stop A" } } };
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ suggestions: [prediction, prediction, { queryPrediction: {} }] })
    );
    await expect(searchAddresses(" Stop ", "session-1", signal)).resolves.toEqual([
      { id: "a", label: "Stop A" },
    ]);
    const [, options] = fetch.mock.calls[0]!;
    const body = JSON.parse(String(options?.body));
    expect(body).toEqual({
      input: "Stop",
      includedRegionCodes: [env.VITE_MAP_COUNTRY_CODE],
      sessionToken: "session-1",
    });
    expect(options?.signal).toBe(signal);
  });

  it("resolves a suggestion to validated coordinates within the same session", async () => {
    env.VITE_GOOGLE_MAPS_API_KEY = "test-key";
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ location: { latitude: 0, longitude: 0 } }))
      .mockResolvedValueOnce(Response.json({ location: { latitude: 91, longitude: 0 } }));
    await expect(resolveAddress({ id: "a/b", label: "Stop A" }, "session-1")).resolves.toEqual({
      id: "a/b",
      label: "Stop A",
      coordinates: { latitude: 0, longitude: 0 },
    });
    expect(String(fetch.mock.calls[0]![0])).toBe(
      "https://places.googleapis.com/v1/places/a%2Fb?sessionToken=session-1"
    );
    await expect(resolveAddress({ id: "c", label: "Stop C" }, "session-1")).rejects.toThrow(/no usable location/);
  });

  it("reports quota exhaustion and malformed responses", async () => {
    env.VITE_GOOGLE_MAPS_API_KEY = "test-key";
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ suggestions: [{ placePrediction: {} }] }));
    await expect(searchAddresses("Stop", "session")).rejects.toThrow(/search limit reached/i);
    await expect(searchAddresses("Stop", "session")).rejects.toThrow(/unexpected response/i);
  });
});

describe("Browser geolocation helper", () => {
  it("maps geolocation permission denied error cleanly", async () => {
    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (_ok: PositionCallback, err: PositionErrorCallback) => {
          err({ code: 1, message: "Denied", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
        },
      },
    });

    await expect(getCurrentLocation()).rejects.toThrow(/permission denied/i);
  });
});
