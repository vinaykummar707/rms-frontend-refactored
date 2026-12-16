import { z } from "zod";
import { env } from "@/config/env";
import {
  isValidCoordinates,
  type AddressSearchResult,
} from "../utils/coordinates";

const AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete";
const PLACE_URL = "https://places.googleapis.com/v1/places";

const autocompleteSchema = z.object({
  suggestions: z.array(z.object({
    placePrediction: z.object({
      placeId: z.string().min(1),
      text: z.object({ text: z.string().min(1) }),
    }).optional(),
  })).optional(),
});

const placeSchema = z.object({
  location: z.object({ latitude: z.number(), longitude: z.number() }),
});

export interface AddressSuggestion {
  id: string;
  label: string;
}

export function isAddressSearchConfigured(): boolean {
  return Boolean(env.VITE_GOOGLE_MAPS_API_KEY?.trim());
}

/** A session groups the keystrokes of one search with the final place lookup for billing. */
export function createAddressSearchSession(): string {
  return crypto.randomUUID();
}

async function request(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Unable to reach address search. Check your connection and try again.", { cause: error });
  }
  if (response.status === 429) {
    throw new Error("Address search limit reached. Select the location manually on the map.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error("Google denied the address search. Check the API key, its restrictions, and that the Places API (New) is enabled.");
  }
  if (!response.ok) throw new Error("Unable to search addresses right now.");
  return response;
}

/**
 * Queries Places Autocomplete (New) restricted to the configured country.
 * Suggestions carry no coordinates; resolve the chosen one with `resolveAddress`.
 */
export async function searchAddresses(
  query: string,
  sessionToken: string,
  signal?: AbortSignal,
): Promise<AddressSuggestion[]> {
  const normalizedQuery = query.trim();
  if (normalizedQuery.length < 3) return [];

  const apiKey = env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) throw new Error("Address search is not configured.");

  const response = await request(AUTOCOMPLETE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text",
    },
    body: JSON.stringify({
      input: normalizedQuery,
      includedRegionCodes: [env.VITE_MAP_COUNTRY_CODE],
      sessionToken,
    }),
  }, signal);

  const parsed = autocompleteSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error("Unexpected response from address search service.");

  return (parsed.data.suggestions ?? [])
    .flatMap(({ placePrediction }) => placePrediction
      ? [{ id: placePrediction.placeId, label: placePrediction.text.text }]
      : [])
    .filter((suggestion, index, all) => all.findIndex(({ id }) => id === suggestion.id) === index)
    .slice(0, 6);
}

/** Fetches the coordinates of a chosen suggestion, closing the autocomplete session. */
export async function resolveAddress(
  suggestion: AddressSuggestion,
  sessionToken: string,
  signal?: AbortSignal,
): Promise<AddressSearchResult> {
  const apiKey = env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) throw new Error("Address search is not configured.");

  const params = new URLSearchParams({ sessionToken });
  const response = await request(`${PLACE_URL}/${encodeURIComponent(suggestion.id)}?${params}`, {
    headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "location" },
  }, signal);

  const parsed = placeSchema.safeParse(await response.json().catch(() => null));
  const coordinates = parsed.success
    ? { latitude: parsed.data.location.latitude, longitude: parsed.data.location.longitude }
    : null;
  if (!coordinates || !isValidCoordinates(coordinates)) {
    throw new Error("That address has no usable location. Pan the map to place the pin.");
  }
  return { ...suggestion, coordinates };
}
