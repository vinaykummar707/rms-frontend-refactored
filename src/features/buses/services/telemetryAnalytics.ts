import type {
  BusAlertSeverity,
  BusAlertType,
  IBusDailySummary,
  IBusTelemetryAlert,
  IBusTelemetryPacket,
} from "@/shared/types/bus";

export const TELEMETRY_THRESHOLDS = {
  overspeedKmh: 75,
  doorMovingKmh: 5,
  overheatingC: 100,
  lowBatteryV: 22.5,
  highBatteryV: 28.8,
  highRpm: 2800,
  harshAccelKmhPerSec: 8,
  harshBrakeKmhPerSec: -10,
  refuelJumpPct: 8,
  stationaryFuelDropPct: 6,
} as const;

export interface DailyUtilizationPoint {
  date: string;
  label: string;
  packets: number;
  distanceKm: number;
  drivingMinutes: number;
  idleMinutes: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  maxCoolantC: number | null;
  minBatteryV: number | null;
  fuelConsumedPct: number;
  overspeedCount: number;
  doorMovingCount: number;
  dtcEventCount: number;
}

export interface FuelEventRecord {
  id: string;
  kind: "refuel" | "anomaly_drop";
  recordedAt: string;
  deltaPct: number;
  fromPct: number;
  toPct: number;
  speedKmh: number | null;
  latitude: number | null;
  longitude: number | null;
}

export interface DtcRecurrenceRecord {
  code: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  activeInLatest: boolean;
}

export interface DerivedTelemetryAlert {
  id: string;
  persisted: boolean;
  alertType: BusAlertType;
  severity: BusAlertSeverity;
  title: string;
  description: string;
  metricValue: number | null;
  thresholdValue: number | null;
  latitude: number | null;
  longitude: number | null;
  recordedAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
}

export interface BusTelemetryReport {
  packetCount: number;
  totalDistanceKm: number;
  drivingMinutes: number;
  idleMinutes: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  fuelConsumedPct: number;
  kmPerFuelPct: number | null;
  packetLossPct: number;
  avgNetworkLagMs: number | null;
  safetyScore: number;
  safetyGrade: "A+" | "A" | "B" | "C" | "D";
  safetyCounts: {
    overspeed: number;
    doorOpenMoving: number;
    harshBraking: number;
    harshAccel: number;
    highRpm: number;
  };
  daily: DailyUtilizationPoint[];
  fuelEvents: FuelEventRecord[];
  dtcHistory: DtcRecurrenceRecord[];
  alerts: DerivedTelemetryAlert[];
}

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDayLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function gradeFromScore(score: number): BusTelemetryReport["safetyGrade"] {
  if (score >= 95) return "A+";
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  return "D";
}

/**
 * Computes utilization, driver safety scorecard, fuel anomalies, DTC recurrence,
 * network SLA, and unified alerts from raw packets (+ optional pre-aggregated
 * daily summaries & persisted alert rows).
 */
export function buildBusTelemetryReport(
  rawPackets: IBusTelemetryPacket[],
  persistedAlerts: IBusTelemetryAlert[] = [],
  persistedDaily: IBusDailySummary[] = []
): BusTelemetryReport {
  const packets = [...rawPackets].sort(
    (a, b) =>
      new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
  );

  let drivingSec = 0;
  let idleSec = 0;
  let maxSpeed = 0;
  let speedSum = 0;
  let speedSamples = 0;
  let fuelConsumedPct = 0;
  let gpsDistanceKm = 0;

  let overspeed = 0;
  let doorOpenMoving = 0;
  let harshBraking = 0;
  let harshAccel = 0;
  let highRpm = 0;

  let seqExpected = 0;
  let seqObserved = 0;
  let lagSumMs = 0;
  let lagSamples = 0;

  const fuelEvents: FuelEventRecord[] = [];
  const dtcMap = new Map<string, DtcRecurrenceRecord>();
  const derivedAlerts: DerivedTelemetryAlert[] = [];

  type DayBucket = {
    packets: number;
    minOdo: number | null;
    maxOdo: number | null;
    gpsKm: number;
    drivingSec: number;
    idleSec: number;
    maxSpeed: number;
    speedSum: number;
    speedSamples: number;
    maxCoolant: number | null;
    minBattery: number | null;
    fuelConsumed: number;
    overspeed: number;
    doorMoving: number;
    dtcEvents: number;
  };
  const dayBuckets = new Map<string, DayBucket>();

  const getOrCreateDay = (isoDate: string): DayBucket => {
    let bucket = dayBuckets.get(isoDate);
    if (!bucket) {
      bucket = {
        packets: 0,
        minOdo: null,
        maxOdo: null,
        gpsKm: 0,
        drivingSec: 0,
        idleSec: 0,
        maxSpeed: 0,
        speedSum: 0,
        speedSamples: 0,
        maxCoolant: null,
        minBattery: null,
        fuelConsumed: 0,
        overspeed: 0,
        doorMoving: 0,
        dtcEvents: 0,
      };
      dayBuckets.set(isoDate, bucket);
    }
    return bucket;
  };

  let minOdo: number | null = null;
  let maxOdo: number | null = null;

  for (let i = 0; i < packets.length; i++) {
    const pkt = packets[i];
    const prev = i > 0 ? packets[i - 1] : null;
    const recMs = new Date(pkt.recorded_at).getTime();
    const recDate = Number.isNaN(recMs)
      ? pkt.recorded_at.slice(0, 10)
      : new Date(recMs).toISOString().slice(0, 10);
    const day = getOrCreateDay(recDate);
    day.packets++;

    if (pkt.received_at) {
      const recvMs = new Date(pkt.received_at).getTime();
      if (Number.isFinite(recMs) && Number.isFinite(recvMs) && recvMs >= recMs) {
        const lag = recvMs - recMs;
        if (lag < 3600_000) {
          lagSumMs += lag;
          lagSamples++;
        }
      }
    }

    if (pkt.odometer_km != null && Number.isFinite(pkt.odometer_km)) {
      minOdo = minOdo === null ? pkt.odometer_km : Math.min(minOdo, pkt.odometer_km);
      maxOdo = maxOdo === null ? pkt.odometer_km : Math.max(maxOdo, pkt.odometer_km);
      day.minOdo = day.minOdo === null ? pkt.odometer_km : Math.min(day.minOdo, pkt.odometer_km);
      day.maxOdo = day.maxOdo === null ? pkt.odometer_km : Math.max(day.maxOdo, pkt.odometer_km);
    }

    const spd =
      pkt.speed_kmh != null && Number.isFinite(pkt.speed_kmh)
        ? pkt.speed_kmh
        : null;
    if (spd !== null) {
      maxSpeed = Math.max(maxSpeed, spd);
      speedSum += spd;
      speedSamples++;
      day.maxSpeed = Math.max(day.maxSpeed, spd);
      day.speedSum += spd;
      day.speedSamples++;
    }

    if (pkt.coolant_temp_c != null && Number.isFinite(pkt.coolant_temp_c)) {
      day.maxCoolant =
        day.maxCoolant === null
          ? pkt.coolant_temp_c
          : Math.max(day.maxCoolant, pkt.coolant_temp_c);
    }

    if (
      pkt.battery_voltage != null &&
      Number.isFinite(pkt.battery_voltage) &&
      pkt.battery_voltage > 0
    ) {
      day.minBattery =
        day.minBattery === null
          ? pkt.battery_voltage
          : Math.min(day.minBattery, pkt.battery_voltage);
    }

    if (spd !== null && spd >= TELEMETRY_THRESHOLDS.overspeedKmh) {
      overspeed++;
      day.overspeed++;
      derivedAlerts.push({
        id: `derived-overspeed-${pkt.id}`,
        persisted: false,
        alertType: "overspeed",
        severity: "warning",
        title: "Overspeeding Threshold Exceeded",
        description: `Recorded ${spd.toFixed(1)} km/h (limit ${TELEMETRY_THRESHOLDS.overspeedKmh} km/h).`,
        metricValue: spd,
        thresholdValue: TELEMETRY_THRESHOLDS.overspeedKmh,
        latitude: pkt.latitude ?? null,
        longitude: pkt.longitude ?? null,
        recordedAt: pkt.recorded_at,
        acknowledgedAt: null,
        resolvedAt: null,
      });
    }

    if (
      pkt.door_open &&
      spd !== null &&
      spd >= TELEMETRY_THRESHOLDS.doorMovingKmh
    ) {
      doorOpenMoving++;
      day.doorMoving++;
      derivedAlerts.push({
        id: `derived-door-${pkt.id}`,
        persisted: false,
        alertType: "door_open_moving",
        severity: "critical",
        title: "Passenger Door Open While Moving",
        description: `Door detected open while travelling at ${spd.toFixed(1)} km/h.`,
        metricValue: spd,
        thresholdValue: TELEMETRY_THRESHOLDS.doorMovingKmh,
        latitude: pkt.latitude ?? null,
        longitude: pkt.longitude ?? null,
        recordedAt: pkt.recorded_at,
        acknowledgedAt: null,
        resolvedAt: null,
      });
    }

    if (
      pkt.engine_rpm != null &&
      pkt.engine_rpm >= TELEMETRY_THRESHOLDS.highRpm
    ) {
      highRpm++;
    }

    if (
      pkt.coolant_temp_c != null &&
      pkt.coolant_temp_c >= TELEMETRY_THRESHOLDS.overheatingC
    ) {
      derivedAlerts.push({
        id: `derived-overheat-${pkt.id}`,
        persisted: false,
        alertType: "overheating",
        severity: "critical",
        title: "Engine Coolant Overheating",
        description: `Coolant reached ${pkt.coolant_temp_c.toFixed(1)} °C (threshold ${TELEMETRY_THRESHOLDS.overheatingC} °C).`,
        metricValue: pkt.coolant_temp_c,
        thresholdValue: TELEMETRY_THRESHOLDS.overheatingC,
        latitude: pkt.latitude ?? null,
        longitude: pkt.longitude ?? null,
        recordedAt: pkt.recorded_at,
        acknowledgedAt: null,
        resolvedAt: null,
      });
    }

    if (
      pkt.battery_voltage != null &&
      pkt.battery_voltage > 0 &&
      pkt.battery_voltage <= TELEMETRY_THRESHOLDS.lowBatteryV
    ) {
      derivedAlerts.push({
        id: `derived-lowbatt-${pkt.id}`,
        persisted: false,
        alertType: "low_battery",
        severity: "warning",
        title: "Low 24V Battery Voltage",
        description: `Battery bus dropped to ${pkt.battery_voltage.toFixed(2)} V (min ${TELEMETRY_THRESHOLDS.lowBatteryV} V).`,
        metricValue: pkt.battery_voltage,
        thresholdValue: TELEMETRY_THRESHOLDS.lowBatteryV,
        latitude: pkt.latitude ?? null,
        longitude: pkt.longitude ?? null,
        recordedAt: pkt.recorded_at,
        acknowledgedAt: null,
        resolvedAt: null,
      });
    }

    const dtcs = Array.isArray(pkt.dtc_codes) ? pkt.dtc_codes : [];
    if (dtcs.length > 0) {
      day.dtcEvents++;
      for (const code of dtcs) {
        const existing = dtcMap.get(code);
        if (!existing) {
          dtcMap.set(code, {
            code,
            count: 1,
            firstSeen: pkt.recorded_at,
            lastSeen: pkt.recorded_at,
            activeInLatest: false,
          });
        } else {
          existing.count++;
          existing.lastSeen = pkt.recorded_at;
        }
      }
      derivedAlerts.push({
        id: `derived-dtc-${pkt.id}`,
        persisted: false,
        alertType: "dtc_fault",
        severity: "critical",
        title: "ECU Diagnostic Trouble Code",
        description: `Active DTC code(s): ${dtcs.join(", ")}`,
        metricValue: dtcs.length,
        thresholdValue: 0,
        latitude: pkt.latitude ?? null,
        longitude: pkt.longitude ?? null,
        recordedAt: pkt.recorded_at,
        acknowledgedAt: null,
        resolvedAt: null,
      });
    }

    if (prev) {
      const prevMs = new Date(prev.recorded_at).getTime();
      const dtSec = (recMs - prevMs) / 1000;

      if (dtSec > 0 && dtSec <= 300) {
        if ((spd ?? 0) >= 2) {
          drivingSec += dtSec;
          day.drivingSec += dtSec;
        } else if (pkt.ignition_on && (pkt.engine_rpm ?? 0) > 0) {
          idleSec += dtSec;
          day.idleSec += dtSec;
        }

        if (
          spd !== null &&
          prev.speed_kmh != null &&
          dtSec >= 1 &&
          dtSec <= 20
        ) {
          const accel = (spd - prev.speed_kmh) / dtSec;
          if (accel <= TELEMETRY_THRESHOLDS.harshBrakeKmhPerSec) {
            harshBraking++;
            derivedAlerts.push({
              id: `derived-brake-${pkt.id}`,
              persisted: false,
              alertType: "harsh_braking",
              severity: "warning",
              title: "Harsh Braking Detected",
              description: `Speed dropped from ${prev.speed_kmh.toFixed(0)} to ${spd.toFixed(0)} km/h in ${Math.round(dtSec)}s.`,
              metricValue: Number(accel.toFixed(1)),
              thresholdValue: TELEMETRY_THRESHOLDS.harshBrakeKmhPerSec,
              latitude: pkt.latitude ?? null,
              longitude: pkt.longitude ?? null,
              recordedAt: pkt.recorded_at,
              acknowledgedAt: null,
              resolvedAt: null,
            });
          } else if (accel >= TELEMETRY_THRESHOLDS.harshAccelKmhPerSec) {
            harshAccel++;
          }
        }
      }

      if (
        prev.latitude != null &&
        prev.longitude != null &&
        pkt.latitude != null &&
        pkt.longitude != null &&
        dtSec > 0 &&
        dtSec <= 600
      ) {
        const legKm = haversineKm(
          prev.latitude,
          prev.longitude,
          pkt.latitude,
          pkt.longitude
        );
        if (legKm < 10) {
          gpsDistanceKm += legKm;
          day.gpsKm += legKm;
        }
      }

      if (
        prev.packet_seq != null &&
        pkt.packet_seq != null &&
        pkt.packet_seq > prev.packet_seq &&
        pkt.packet_seq - prev.packet_seq <= 100
      ) {
        seqExpected += pkt.packet_seq - prev.packet_seq;
        seqObserved += 1;
      }

      if (prev.fuel_level_pct != null && pkt.fuel_level_pct != null) {
        const delta = pkt.fuel_level_pct - prev.fuel_level_pct;
        if (delta < 0 && Math.abs(delta) < 40) {
          fuelConsumedPct += Math.abs(delta);
          day.fuelConsumed += Math.abs(delta);
        }
        if (delta >= TELEMETRY_THRESHOLDS.refuelJumpPct) {
          fuelEvents.push({
            id: `refuel-${pkt.id}`,
            kind: "refuel",
            recordedAt: pkt.recorded_at,
            deltaPct: Number(delta.toFixed(1)),
            fromPct: Number(prev.fuel_level_pct.toFixed(1)),
            toPct: Number(pkt.fuel_level_pct.toFixed(1)),
            speedKmh: spd,
            latitude: pkt.latitude ?? null,
            longitude: pkt.longitude ?? null,
          });
        } else if (
          delta <= -TELEMETRY_THRESHOLDS.stationaryFuelDropPct &&
          (spd ?? 0) < 2 &&
          (prev.speed_kmh ?? 0) < 2
        ) {
          fuelEvents.push({
            id: `drop-${pkt.id}`,
            kind: "anomaly_drop",
            recordedAt: pkt.recorded_at,
            deltaPct: Number(delta.toFixed(1)),
            fromPct: Number(prev.fuel_level_pct.toFixed(1)),
            toPct: Number(pkt.fuel_level_pct.toFixed(1)),
            speedKmh: spd,
            latitude: pkt.latitude ?? null,
            longitude: pkt.longitude ?? null,
          });
          derivedAlerts.push({
            id: `derived-fueldrop-${pkt.id}`,
            persisted: false,
            alertType: "fuel_drop",
            severity: "critical",
            title: "Sudden Stationary Fuel Drop",
            description: `Fuel dropped ${Math.abs(delta).toFixed(1)}% (${prev.fuel_level_pct.toFixed(0)}% → ${pkt.fuel_level_pct.toFixed(0)}%) while bus was stationary.`,
            metricValue: Number(Math.abs(delta).toFixed(1)),
            thresholdValue: TELEMETRY_THRESHOLDS.stationaryFuelDropPct,
            latitude: pkt.latitude ?? null,
            longitude: pkt.longitude ?? null,
            recordedAt: pkt.recorded_at,
            acknowledgedAt: null,
            resolvedAt: null,
          });
        }
      }
    }
  }

  const latestDtcs = new Set(packets.at(-1)?.dtc_codes ?? []);
  const dtcHistory = Array.from(dtcMap.values())
    .map((item) => ({ ...item, activeInLatest: latestDtcs.has(item.code) }))
    .sort((a, b) => b.count - a.count);

  const odoDistanceKm =
    minOdo !== null && maxOdo !== null && maxOdo > minOdo ? maxOdo - minOdo : 0;
  const totalDistanceKm = Number(
    (odoDistanceKm > 0 ? odoDistanceKm : gpsDistanceKm).toFixed(2)
  );
  const roundedFuel = Number(fuelConsumedPct.toFixed(1));
  const kmPerFuelPct =
    roundedFuel > 0.5 && totalDistanceKm > 0
      ? Number((totalDistanceKm / roundedFuel).toFixed(2))
      : null;

  const packetLossPct =
    seqExpected > 0
      ? Number(
          Math.max(
            0,
            ((seqExpected - seqObserved) / seqExpected) * 100
          ).toFixed(1)
        )
      : 0;

  const dailyMap = new Map<string, DailyUtilizationPoint>();
  for (const row of persistedDaily) {
    dailyMap.set(row.summary_date, {
      date: row.summary_date,
      label: formatDayLabel(row.summary_date),
      packets: row.packet_count,
      distanceKm: Number(Number(row.distance_km || 0).toFixed(2)),
      drivingMinutes: Math.round((row.driving_packets * 15) / 60),
      idleMinutes: Math.round((row.idle_packets * 15) / 60),
      maxSpeedKmh: Number(Number(row.max_speed_kmh || 0).toFixed(1)),
      avgSpeedKmh: Number(Number(row.avg_speed_kmh || 0).toFixed(1)),
      maxCoolantC: row.max_coolant_c != null ? Number(row.max_coolant_c) : null,
      minBatteryV: row.min_battery_v != null ? Number(row.min_battery_v) : null,
      fuelConsumedPct:
        row.fuel_start_pct != null && row.fuel_end_pct != null
          ? Number(
              Math.max(
                0,
                Number(row.fuel_start_pct) - Number(row.fuel_end_pct)
              ).toFixed(1)
            )
          : 0,
      overspeedCount: row.overspeed_count,
      doorMovingCount: row.door_moving_count,
      dtcEventCount: row.dtc_event_count,
    });
  }

  for (const [date, b] of dayBuckets.entries()) {
    const dayOdo =
      b.minOdo !== null && b.maxOdo !== null && b.maxOdo > b.minOdo
        ? b.maxOdo - b.minOdo
        : 0;
    dailyMap.set(date, {
      date,
      label: formatDayLabel(date),
      packets: b.packets,
      distanceKm: Number((dayOdo > 0 ? dayOdo : b.gpsKm).toFixed(2)),
      drivingMinutes: Math.round(b.drivingSec / 60),
      idleMinutes: Math.round(b.idleSec / 60),
      maxSpeedKmh: Number(b.maxSpeed.toFixed(1)),
      avgSpeedKmh:
        b.speedSamples > 0
          ? Number((b.speedSum / b.speedSamples).toFixed(1))
          : 0,
      maxCoolantC:
        b.maxCoolant != null ? Number(b.maxCoolant.toFixed(1)) : null,
      minBatteryV:
        b.minBattery != null ? Number(b.minBattery.toFixed(2)) : null,
      fuelConsumedPct: Number(b.fuelConsumed.toFixed(1)),
      overspeedCount: b.overspeed,
      doorMovingCount: b.doorMoving,
      dtcEventCount: b.dtcEvents,
    });
  }

  const daily = Array.from(dailyMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const penalty =
    doorOpenMoving * 12 +
    overspeed * 4 +
    harshBraking * 5 +
    harshAccel * 3 +
    Math.min(15, highRpm * 1.5);
  const safetyScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));

  const persistedMapped: DerivedTelemetryAlert[] = persistedAlerts.map((a) => ({
    id: a.id,
    persisted: true,
    alertType: a.alert_type,
    severity: a.severity,
    title: a.title,
    description: a.description || "",
    metricValue: a.metric_value ?? null,
    thresholdValue: a.threshold_value ?? null,
    latitude: a.latitude ?? null,
    longitude: a.longitude ?? null,
    recordedAt: a.recorded_at,
    acknowledgedAt: a.acknowledged_at ?? null,
    resolvedAt: a.resolved_at ?? null,
  }));

  const combinedAlerts =
    persistedMapped.length > 0
      ? [
          ...persistedMapped,
          ...derivedAlerts.filter(
            (d) => d.alertType === "harsh_braking" || d.alertType === "fuel_drop"
          ),
        ]
      : derivedAlerts;

  combinedAlerts.sort(
    (a, b) =>
      new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
  );

  return {
    packetCount: packets.length,
    totalDistanceKm,
    drivingMinutes: Math.round(drivingSec / 60),
    idleMinutes: Math.round(idleSec / 60),
    maxSpeedKmh: Number(maxSpeed.toFixed(1)),
    avgSpeedKmh:
      speedSamples > 0 ? Number((speedSum / speedSamples).toFixed(1)) : 0,
    fuelConsumedPct: roundedFuel,
    kmPerFuelPct,
    packetLossPct,
    avgNetworkLagMs:
      lagSamples > 0 ? Math.round(lagSumMs / lagSamples) : null,
    safetyScore,
    safetyGrade: gradeFromScore(safetyScore),
    safetyCounts: {
      overspeed,
      doorOpenMoving,
      harshBraking,
      harshAccel,
      highRpm,
    },
    daily,
    fuelEvents: fuelEvents.reverse(),
    dtcHistory,
    alerts: combinedAlerts.slice(0, 100),
  };
}
