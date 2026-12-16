import { describe, it, expect } from "vitest";
import {
  busSchema,
  isValidIpv4,
  normalizeRegistrationNumber,
} from "@/shared/schemas/bus.schema";
import { mapBusMutationError } from "../services/busService";

describe("Bus Registry schema and helpers", () => {
  it("normalizes registration numbers by trimming and uppercasing", () => {
    expect(normalizeRegistrationNumber("  ka-01-f-1234  ")).toBe("KA-01-F-1234");
  });

  it("validates IPv4 addresses accurately", () => {
    expect(isValidIpv4("192.168.4.1")).toBe(true);
    expect(isValidIpv4("10.0.0.254")).toBe(true);
    expect(isValidIpv4("256.1.1.1")).toBe(false);
    expect(isValidIpv4("192.168.1")).toBe(false);
    expect(isValidIpv4("not-an-ip")).toBe(false);
  });

  it("allows creating a bus with only registration_number and depot context", () => {
    const result = busSchema.safeParse({
      organization_id: "org-1",
      region_id: "reg-1",
      depot_id: "dep-1",
      registration_number: "KA-01-FA-9901",
      wifi_ip: "",
      cameras: [],
    });

    expect(result.success).toBe(true);
  });

  it("rejects invalid wifi_ip when provided", () => {
    const result = busSchema.safeParse({
      organization_id: "org-1",
      region_id: "reg-1",
      depot_id: "dep-1",
      registration_number: "KA-01-FA-9901",
      wifi_ip: "999.168.1.1",
      cameras: [],
    });

    expect(result.success).toBe(false);
  });

  it("accepts multiple cameras with optional label, serial_number, and maker", () => {
    const result = busSchema.safeParse({
      organization_id: "org-1",
      region_id: "reg-1",
      depot_id: "dep-1",
      registration_number: "KA-01-FA-9902",
      wifi_ip: "192.168.4.1",
      cameras: [
        {
          camera_ip: "192.168.10.21",
          label: "Front Windshield",
          serial_number: "SN-CAM-001",
          maker: "Hikvision",
        },
        {
          camera_ip: "192.168.10.22",
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("rejects duplicate camera IPs on the same bus", () => {
    const result = busSchema.safeParse({
      organization_id: "org-1",
      region_id: "reg-1",
      depot_id: "dep-1",
      registration_number: "KA-01-FA-9903",
      cameras: [
        { camera_ip: "192.168.10.21", label: "Front" },
        { camera_ip: "192.168.10.21", label: "Rear" },
      ],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain("Duplicate camera IP");
    }
  });

  it("allows creating a personal bus for regular customers without org/region/depot", () => {
    const result = busSchema.safeParse({
      organization_id: null,
      region_id: null,
      depot_id: null,
      created_by: "user-1",
      registration_number: "KA-01-FA-9910",
      wifi_ip: "",
      cameras: [],
    });

    expect(result.success).toBe(true);
  });

  it("maps Postgres unique constraint violations to readable messages", () => {
    const regErr = mapBusMutationError({
      code: "23505",
      message:
        'duplicate key value violates unique constraint "idx_buses_org_registration_unique"',
    });
    expect(regErr.message).toContain("already exists in this organization");

    const personalErr = mapBusMutationError({
      code: "23505",
      message:
        'duplicate key value violates unique constraint "idx_buses_personal_registration_unique"',
    });
    expect(personalErr.message).toContain("already exists in your fleet");

    const camErr = mapBusMutationError({
      code: "23505",
      message:
        'duplicate key value violates unique constraint "idx_bus_cameras_bus_ip_unique"',
    });
    expect(camErr.message).toContain("Duplicate camera IP");
  });
});
