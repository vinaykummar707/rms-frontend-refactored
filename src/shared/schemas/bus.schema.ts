import { z } from "zod";

export const IPV4_REGEX =
  /^(25[0-5]|2[0-4]\d|[01]?\d\d?)(\.(25[0-5]|2[0-4]\d|[01]?\d\d?)){3}$/;

export function normalizeRegistrationNumber(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidIpv4(value: string): boolean {
  return IPV4_REGEX.test(value.trim());
}

export function isValidStreamUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const STREAM_PROTOCOLS = ["hls", "mjpeg", "webrtc", "iframe"] as const;

export const busCameraSchema = z.object({
  id: z.string().optional(),
  camera_ip: z
    .string()
    .trim()
    .min(1, "Camera IP address is required")
    .refine((val) => isValidIpv4(val), "Enter a valid IPv4 address (e.g. 192.168.1.50)"),
  label: z
    .string()
    .trim()
    .max(60, "Label must be 60 characters or less")
    .optional()
    .nullable(),
  serial_number: z
    .string()
    .trim()
    .max(80, "Serial number must be 80 characters or less")
    .optional()
    .nullable(),
  maker: z
    .string()
    .trim()
    .max(80, "Maker must be 80 characters or less")
    .optional()
    .nullable(),
  stream_url: z
    .string()
    .trim()
    .max(500, "Stream URL must be 500 characters or less")
    .optional()
    .nullable()
    .refine(
      (val) => !val || isValidStreamUrl(val),
      "Enter a valid http:// or https:// stream URL"
    ),
  stream_protocol: z.enum(STREAM_PROTOCOLS).nullable().optional().default("hls"),
  display_order: z.number().int().nonnegative().optional(),
});

export const busSchema = z
  .object({
    organization_id: z.string().min(1).nullable().optional(),
    region_id: z.string().min(1).nullable().optional(),
    depot_id: z.string().min(1).nullable().optional(),
    created_by: z.string().min(1).nullable().optional(),
    registration_number: z
      .string()
      .trim()
      .min(2, "Registration number must be at least 2 characters")
      .max(30, "Registration number must be 30 characters or less"),
    wifi_ip: z
      .string()
      .trim()
      .optional()
      .nullable()
      .refine(
        (val) => !val || isValidIpv4(val),
        "Enter a valid IPv4 address (e.g. 192.168.4.1)"
      ),
    device_id: z
      .string()
      .trim()
      .max(80, "Device ID must be 80 characters or less")
      .optional()
      .nullable(),
    active: z.boolean().default(true),
    cameras: z.array(busCameraSchema).default([]),
  })
  .superRefine((data, ctx) => {
    const seen = new Map<string, number>();
    data.cameras.forEach((cam, idx) => {
      const ip = cam.camera_ip.trim();
      if (!ip) return;
      if (seen.has(ip)) {
        ctx.addIssue({
          code: "custom",
          path: ["cameras", idx, "camera_ip"],
          message: `Duplicate camera IP "${ip}" on the same bus`,
        });
      } else {
        seen.set(ip, idx);
      }
    });
  });

export type BusCameraFormValues = z.infer<typeof busCameraSchema>;
export type BusFormValues = z.infer<typeof busSchema>;
