import { describe, expect, it } from "vitest";
import {
  formatPacketAge,
  getBusTelemetryStatus,
  normalizeTelemetryRow,
} from "../services/busTelemetryService";
import { buildBusTelemetryReport } from "../services/telemetryAnalytics";
import { busCameraSchema, busSchema, isValidStreamUrl } from "@/shared/schemas/bus.schema";
import type { IBusTelemetryLatest, IBusTelemetryPacket } from "@/shared/types/bus";

const NOW = new Date("2026-12-16T10:00:00.000Z").getTime();

function makeLatest(overrides: Partial<IBusTelemetryLatest> = {}): IBusTelemetryLatest {
  return {
    bus_id: "bus-1",
    organization_id: "org-1",
    region_id: "region-1",
    depot_id: "depot-1",
    packet_seq: 1,
    recorded_at: new Date(NOW - 10_000).toISOString(),
    received_at: new Date(NOW - 9_000).toISOString(),
    latitude: 12.9716,
    longitude: 77.5946,
    speed_kmh: 38,
    heading_deg: 90,
    satellites: 11,
    engine_rpm: 1650,
    coolant_temp_c: 82,
    fuel_level_pct: 64,
    battery_voltage: 24.3,
    odometer_km: 12450,
    ignition_on: true,
    door_open: false,
    dtc_codes: [],
    can_payload: {},
    ...overrides,
  };
}

describe("busTelemetryService helpers", () => {
  it("classifies telemetry health status accurately", () => {
    expect(getBusTelemetryStatus(null, NOW)).toBe("none");
    expect(getBusTelemetryStatus(makeLatest({ speed_kmh: 42 }), NOW)).toBe("moving");
    expect(getBusTelemetryStatus(makeLatest({ speed_kmh: 0.5 }), NOW)).toBe("idle");
    expect(
      getBusTelemetryStatus(makeLatest({ dtc_codes: ["P0118"] }), NOW)
    ).toBe("fault");
    expect(
      getBusTelemetryStatus(
        makeLatest({
          recorded_at: new Date(NOW - 5 * 60_000).toISOString(),
          received_at: new Date(NOW - 5 * 60_000).toISOString(),
        }),
        NOW
      )
    ).toBe("offline");
    expect(
      getBusTelemetryStatus(
        makeLatest({
          dtc_codes: ["SPN-110"],
          recorded_at: new Date(NOW - 5 * 60_000).toISOString(),
          received_at: new Date(NOW - 5 * 60_000).toISOString(),
        }),
        NOW
      )
    ).toBe("fault");
  });

  it("formats packet ages across units", () => {
    expect(formatPacketAge(null, NOW)).toBe("No packet");
    expect(formatPacketAge(new Date(NOW - 2000).toISOString(), NOW)).toBe("Just now");
    expect(formatPacketAge(new Date(NOW - 25_000).toISOString(), NOW)).toBe("25s ago");
    expect(formatPacketAge(new Date(NOW - 4 * 60_000).toISOString(), NOW)).toBe("4m ago");
    expect(formatPacketAge(new Date(NOW - 2 * 3600_000).toISOString(), NOW)).toBe("2h ago");
  });

  it("normalizes string numerics and nullable JSON fields from Postgres", () => {
    const normalized = normalizeTelemetryRow({
      bus_id: "bus-1",
      latitude: "12.9716" as unknown as number,
      longitude: "77.5946" as unknown as number,
      speed_kmh: "44.5" as unknown as number,
      battery_voltage: "24.2" as unknown as number,
      dtc_codes: null as unknown as string[],
      can_payload: null as unknown as Record<string, unknown>,
    });

    expect(normalized.latitude).toBe(12.9716);
    expect(normalized.longitude).toBe(77.5946);
    expect(normalized.speed_kmh).toBe(44.5);
    expect(normalized.battery_voltage).toBe(24.2);
    expect(normalized.dtc_codes).toEqual([]);
    expect(normalized.can_payload).toEqual({});
  });
});

describe("bus stream and device_id schema validation", () => {
  it("validates http and https stream URLs and rejects invalid ones", () => {
    expect(isValidStreamUrl("")).toBe(true);
    expect(isValidStreamUrl("https://stream.example.com/live.m3u8")).toBe(true);
    expect(isValidStreamUrl("http://192.168.1.50:8080/video")).toBe(true);
    expect(isValidStreamUrl("javascript:alert(1)")).toBe(false);
    expect(isValidStreamUrl("not-a-url")).toBe(false);
  });

  it("validates camera schema with optional null or valid stream fields", () => {
    const withoutStream = busCameraSchema.safeParse({
      camera_ip: "192.168.10.21",
      label: "Front Door",
      stream_url: null,
      stream_protocol: null,
    });
    expect(withoutStream.success).toBe(true);

    const withHls = busCameraSchema.safeParse({
      camera_ip: "192.168.10.21",
      stream_url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
      stream_protocol: "hls",
    });
    expect(withHls.success).toBe(true);

    const invalidProto = busCameraSchema.safeParse({
      camera_ip: "192.168.10.21",
      stream_url: "rtsp://192.168.10.21/live",
      stream_protocol: "hls",
    });
    expect(invalidProto.success).toBe(false);
  });

  it("accepts bus payload with device_id", () => {
    const res = busSchema.safeParse({
      organization_id: "11111111-1111-1111-1111-111111111111",
      region_id: "22222222-2222-2222-2222-222222222222",
      depot_id: "33333333-3333-3333-3333-333333333333",
      registration_number: "KA01F1234",
      wifi_ip: "192.168.4.1",
      device_id: "OBU-KA01-1234",
      active: true,
      cameras: [],
    });
    expect(res.success).toBe(true);
  });
});

describe("buildBusTelemetryReport", () => {
  function makePacket(
    seq: number,
    offsetSec: number,
    overrides: Partial<IBusTelemetryPacket> = {}
  ): IBusTelemetryPacket {
    const rec = new Date(NOW + offsetSec * 1000).toISOString();
    const recv = new Date(NOW + offsetSec * 1000 + 1200).toISOString();
    return {
      id: `pkt-${seq}`,
      bus_id: "bus-1",
      organization_id: "org-1",
      region_id: "region-1",
      depot_id: "depot-1",
      packet_seq: seq,
      recorded_at: rec,
      received_at: recv,
      latitude: 17.44 + seq * 0.001,
      longitude: 78.38 + seq * 0.001,
      speed_kmh: 40,
      heading_deg: 90,
      satellites: 10,
      ignition_on: true,
      engine_rpm: 1500,
      coolant_temp_c: 84,
      fuel_level_pct: 70,
      battery_voltage: 24.4,
      odometer_km: 10000 + seq * 0.5,
      door_open: false,
      dtc_codes: [],
      can_payload: {},
      ...overrides,
    };
  }

  it("computes utilization, safety violations, fuel events, DTC recurrence, and packet loss", () => {
    const packets: IBusTelemetryPacket[] = [
      makePacket(1, 0, { speed_kmh: 45, fuel_level_pct: 70, odometer_km: 10000 }),
      makePacket(2, 60, { speed_kmh: 82, engine_rpm: 2950, fuel_level_pct: 68, odometer_km: 10002 }),
      makePacket(3, 64, { speed_kmh: 25, door_open: true, fuel_level_pct: 67, odometer_km: 10002.4, dtc_codes: ["P0217"] }),
      makePacket(5, 124, { speed_kmh: 0, engine_rpm: 750, ignition_on: true, fuel_level_pct: 67, odometer_km: 10003 }),
      makePacket(6, 184, { speed_kmh: 0, engine_rpm: 0, ignition_on: false, fuel_level_pct: 58, odometer_km: 10003 }),
      makePacket(7, 244, { speed_kmh: 0, engine_rpm: 0, ignition_on: false, fuel_level_pct: 92, odometer_km: 10003 }),
    ];

    const report = buildBusTelemetryReport(packets);

    expect(report.packetCount).toBe(6);
    expect(report.totalDistanceKm).toBe(3);
    expect(report.maxSpeedKmh).toBe(82);
    expect(report.safetyCounts.overspeed).toBe(1);
    expect(report.safetyCounts.doorOpenMoving).toBe(1);
    expect(report.safetyCounts.harshBraking).toBe(1);
    expect(report.safetyCounts.highRpm).toBe(1);
    expect(report.safetyScore).toBeLessThan(85);
    expect(report.packetLossPct).toBeGreaterThan(0);
    expect(report.avgNetworkLagMs).toBe(1200);
    expect(report.fuelEvents.map((e) => e.kind).sort()).toEqual([
      "anomaly_drop",
      "refuel",
    ]);
    expect(report.dtcHistory).toHaveLength(1);
    expect(report.dtcHistory[0].code).toBe("P0217");
    expect(report.dtcHistory[0].activeInLatest).toBe(false);
    expect(report.alerts.some((a) => a.alertType === "fuel_drop")).toBe(true);
    expect(report.alerts.some((a) => a.alertType === "door_open_moving")).toBe(true);
    expect(report.daily).toHaveLength(1);
  });
});
