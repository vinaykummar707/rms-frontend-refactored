import { env } from "@/config/env";

/** Google's documented development Map ID; supports Advanced Markers but not cloud styling. */
const DEMO_MAP_ID = "DEMO_MAP_ID";

export const googleMapsApiKey = env.VITE_GOOGLE_MAPS_API_KEY;
export const googleMapsMapId = env.VITE_GOOGLE_MAPS_MAP_ID || DEMO_MAP_ID;
export const googleMapsConfigured = Boolean(googleMapsApiKey);
