import { z } from "zod";

const envSchema = z.object({
  VITE_SUPABASE_URL: z
    .string()
    .url()
    .default("https://supabase.navitronix.in"),
  VITE_SUPABASE_ANON_KEY: z
    .string()
    .min(1)
    .default(
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzU4MzkzMDAwLCJleHAiOjE5MTYxNTk0MDB9.ndWaEbKzxiLYhEvyBugDAsPFRhMhgi26g0PBk1alXyU"
    ),
  VITE_CONTROLLER_API_URL: z
    .string()
    .url()
    .default("https://api.navitronix.in/navitranix/api"),
  VITE_BITMAP_API_URL: z
    .string()
    .url()
    .default("http://localhost:5288/api/bitmap"),
  VITE_V1_APP_URL: z
    .string()
    .default("http://31.97.228.29:9091"),
  VITE_TTS_API_URL: z
    .string()
    .trim()
    .optional()
    .default(""),
  VITE_SARVAM_API_KEY: z
    .string()
    .optional()
    .default(""),
  VITE_GOOGLE_MAPS_API_KEY: z
    .string()
    .trim()
    .optional()
    .default(""),
  VITE_GOOGLE_MAPS_MAP_ID: z
    .string()
    .trim()
    .optional()
    .default(""),
  VITE_MAP_DEFAULT_LATITUDE: z.coerce
    .number()
    .min(-90)
    .max(90)
    .default(20.5937)
    .catch(20.5937),
  VITE_MAP_DEFAULT_LONGITUDE: z.coerce
    .number()
    .min(-180)
    .max(180)
    .default(78.9629)
    .catch(78.9629),
  VITE_MAP_DEFAULT_ZOOM: z.coerce
    .number()
    .min(1)
    .max(20)
    .default(5)
    .catch(5),
  VITE_MAP_COUNTRY_CODE: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2}$/)
    .default("in")
    .catch("in"),
});

export type AppEnvironment = z.infer<typeof envSchema>;

function emptyToUndefined(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const parsedEnv = envSchema.safeParse({
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: emptyToUndefined(import.meta.env.VITE_SUPABASE_ANON_KEY),
  VITE_CONTROLLER_API_URL: import.meta.env.VITE_CONTROLLER_API_URL,
  VITE_BITMAP_API_URL: import.meta.env.VITE_BITMAP_API_URL,
  VITE_V1_APP_URL: import.meta.env.VITE_V1_APP_URL,
  VITE_TTS_API_URL: emptyToUndefined(import.meta.env.VITE_TTS_API_URL),
  VITE_SARVAM_API_KEY: import.meta.env.VITE_SARVAM_API_KEY,
  VITE_GOOGLE_MAPS_API_KEY: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
  VITE_GOOGLE_MAPS_MAP_ID: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID,
  VITE_MAP_DEFAULT_LATITUDE: emptyToUndefined(import.meta.env.VITE_MAP_DEFAULT_LATITUDE),
  VITE_MAP_DEFAULT_LONGITUDE: emptyToUndefined(import.meta.env.VITE_MAP_DEFAULT_LONGITUDE),
  VITE_MAP_DEFAULT_ZOOM: emptyToUndefined(import.meta.env.VITE_MAP_DEFAULT_ZOOM),
  VITE_MAP_COUNTRY_CODE: emptyToUndefined(import.meta.env.VITE_MAP_COUNTRY_CODE),
});

if (!parsedEnv.success) {
  console.error(
    "Invalid application environment configuration:",
    parsedEnv.error.format()
  );
}

export const env: AppEnvironment = parsedEnv.success
  ? parsedEnv.data
  : envSchema.parse({});

