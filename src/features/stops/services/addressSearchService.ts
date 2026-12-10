import { z } from "zod";
import { env } from "@/config/env";
import {
  isValidCoordinates,
  type AddressSearchResult,
} from "../utils/coordinates";

const geoapifyFeatureSchema = z.object({
  properties: z.object({
    place_id: z.string().optional(),
    formatted: z.string().min(1),
    lat: z.number(),
    lon: z.number(),
  }),
});

const geoapifyResponseSchema = z.object({
  features: z.array(geoapifyFeatureSchema),
});

export function isAddressSearchConfigured(): boolean {
  return Boolean(env.VITE_GEOAPIFY_API_KEY?.trim());
}

/**
 * Queries Geoapify Address Autocomplete restricted to the configured country code.
 */
export async function searchAddresses(
  query: string,
  signal?: AbortSignal
): Promise<AddressSearchResult[]> {
  const apiKey = env.VITE_GEOAPIFY_API_KEY;
  const normalizedQuery = query.trim();

  if (normalizedQuery.length < 3) {
    return [];
  }

  if (!apiKey) {
    throw new Error("Address search is not configured.");
  }

  const params = new URLSearchParams({
    text: normalizedQuery,
    filter: `countrycode:${env.VITE_MAP_COUNTRY_CODE}`,
    format: "geojson",
    limit: "6",
    apiKey,
  });

  let response: Response;
  try {
    response = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${params}`, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("Unable to reach address search. Check your connection and try again.", { cause: error });
  }

  if (response.status === 429) {
    throw new Error(
      "Address search limit reached. Select the location manually on the map."
    );
  }

  if (!response.ok) {
    throw new Error("Unable to search addresses right now.");
  }

  const rawJson: unknown = await response.json().catch(() => null);
  const parsed = geoapifyResponseSchema.safeParse(rawJson);

  if (!parsed.success) {
    throw new Error("Unexpected response from address search service.");
  }

  return parsed.data.features
    .map(({ properties }) => ({
      id: properties.place_id ?? `${properties.lat}:${properties.lon}:${properties.formatted}`,
      label: properties.formatted,
      coordinates: {
        latitude: properties.lat,
        longitude: properties.lon,
      },
    }))
    .filter((result, index, results) =>
      isValidCoordinates(result.coordinates) &&
      results.findIndex((candidate) => candidate.id === result.id) === index
    );
}
