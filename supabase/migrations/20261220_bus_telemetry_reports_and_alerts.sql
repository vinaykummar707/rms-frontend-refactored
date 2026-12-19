-- ==============================================================================
-- Migration: Bus Telemetry Alerts & Daily Summary Reports (ITMS)
-- Target: Supabase PostgreSQL Database
-- Additive only — builds on public.bus_telemetry_packets and public.buses.
-- Goals:
--   1. Create public.bus_telemetry_alerts for real-time exception & safety inbox
--   2. Create public.bus_daily_summaries for fast multi-day fleet reporting
--   3. Add trigger on bus_telemetry_packets to evaluate alert rules & roll up daily stats
--   4. Add scope-aware RLS (STU org/region/depot + Regular Customer 'own') & Realtime
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Telemetry Alerts & Exception Log
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bus_telemetry_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  organization_id UUID NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  region_id UUID NULL REFERENCES public.regions(id) ON DELETE CASCADE,
  depot_id UUID NULL REFERENCES public.depots(id) ON DELETE CASCADE,
  packet_id UUID NULL REFERENCES public.bus_telemetry_packets(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL CHECK (
    alert_type IN (
      'overspeed',
      'door_open_moving',
      'overheating',
      'low_battery',
      'high_battery',
      'dtc_fault',
      'harsh_braking',
      'fuel_drop'
    )
  ),
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
  title TEXT NOT NULL,
  description TEXT NULL,
  metric_value NUMERIC(10,2) NULL,
  threshold_value NUMERIC(10,2) NULL,
  latitude DOUBLE PRECISION NULL,
  longitude DOUBLE PRECISION NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  acknowledged_at TIMESTAMPTZ NULL,
  acknowledged_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_bus_telemetry_alerts_bus_recorded
  ON public.bus_telemetry_alerts (bus_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_bus_telemetry_alerts_depot_open
  ON public.bus_telemetry_alerts (depot_id, resolved_at, recorded_at DESC);

-- ------------------------------------------------------------------------------
-- 2. Pre-Aggregated Daily Utilization & Health Summaries
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bus_daily_summaries (
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  summary_date DATE NOT NULL,
  organization_id UUID NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  region_id UUID NULL REFERENCES public.regions(id) ON DELETE CASCADE,
  depot_id UUID NULL REFERENCES public.depots(id) ON DELETE CASCADE,
  packet_count INTEGER NOT NULL DEFAULT 0,
  min_odometer_km NUMERIC(12,2) NULL,
  max_odometer_km NUMERIC(12,2) NULL,
  distance_km NUMERIC(10,2) NOT NULL DEFAULT 0,
  driving_packets INTEGER NOT NULL DEFAULT 0,
  idle_packets INTEGER NOT NULL DEFAULT 0,
  max_speed_kmh NUMERIC(6,2) NULL,
  speed_sum_kmh NUMERIC(12,2) NOT NULL DEFAULT 0,
  speed_samples INTEGER NOT NULL DEFAULT 0,
  avg_speed_kmh NUMERIC(6,2) NULL,
  max_rpm INTEGER NULL,
  max_coolant_c NUMERIC(5,1) NULL,
  min_battery_v NUMERIC(5,2) NULL,
  fuel_start_pct NUMERIC(5,2) NULL,
  fuel_end_pct NUMERIC(5,2) NULL,
  overspeed_count INTEGER NOT NULL DEFAULT 0,
  door_moving_count INTEGER NOT NULL DEFAULT 0,
  dtc_event_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (bus_id, summary_date)
);

CREATE INDEX IF NOT EXISTS idx_bus_daily_summaries_depot_date
  ON public.bus_daily_summaries (depot_id, summary_date DESC);

-- ------------------------------------------------------------------------------
-- 3. Automatic Trigger: Alert Evaluation + Daily Summary Rollup on Packet Insert
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_bus_telemetry_packet_analytics()
RETURNS TRIGGER AS $$
DECLARE
  v_date DATE := (NEW.recorded_at AT TIME ZONE 'UTC')::DATE;
  v_is_overspeed BOOLEAN := COALESCE(NEW.speed_kmh, 0) >= 75;
  v_is_door_moving BOOLEAN := COALESCE(NEW.door_open, false) AND COALESCE(NEW.speed_kmh, 0) >= 5;
  v_is_overheating BOOLEAN := COALESCE(NEW.coolant_temp_c, 0) >= 100;
  v_is_low_battery BOOLEAN := NEW.battery_voltage IS NOT NULL AND NEW.battery_voltage > 0 AND NEW.battery_voltage <= 22.5;
  v_is_high_battery BOOLEAN := NEW.battery_voltage IS NOT NULL AND NEW.battery_voltage >= 28.8;
  v_has_dtc BOOLEAN := COALESCE(array_length(NEW.dtc_codes, 1), 0) > 0;
  v_is_driving BOOLEAN := COALESCE(NEW.speed_kmh, 0) >= 2;
  v_is_idle BOOLEAN := COALESCE(NEW.ignition_on, false) AND COALESCE(NEW.speed_kmh, 0) < 2 AND COALESCE(NEW.engine_rpm, 0) > 0;
BEGIN
  -- 3a. Upsert Daily Summary
  INSERT INTO public.bus_daily_summaries (
    bus_id,
    summary_date,
    organization_id,
    region_id,
    depot_id,
    packet_count,
    min_odometer_km,
    max_odometer_km,
    distance_km,
    driving_packets,
    idle_packets,
    max_speed_kmh,
    speed_sum_kmh,
    speed_samples,
    avg_speed_kmh,
    max_rpm,
    max_coolant_c,
    min_battery_v,
    fuel_start_pct,
    fuel_end_pct,
    overspeed_count,
    door_moving_count,
    dtc_event_count,
    updated_at
  )
  VALUES (
    NEW.bus_id,
    v_date,
    NEW.organization_id,
    NEW.region_id,
    NEW.depot_id,
    1,
    NEW.odometer_km,
    NEW.odometer_km,
    0,
    CASE WHEN v_is_driving THEN 1 ELSE 0 END,
    CASE WHEN v_is_idle THEN 1 ELSE 0 END,
    NEW.speed_kmh,
    CASE WHEN NEW.speed_kmh IS NOT NULL THEN NEW.speed_kmh ELSE 0 END,
    CASE WHEN NEW.speed_kmh IS NOT NULL THEN 1 ELSE 0 END,
    NEW.speed_kmh,
    NEW.engine_rpm,
    NEW.coolant_temp_c,
    NEW.battery_voltage,
    NEW.fuel_level_pct,
    NEW.fuel_level_pct,
    CASE WHEN v_is_overspeed THEN 1 ELSE 0 END,
    CASE WHEN v_is_door_moving THEN 1 ELSE 0 END,
    CASE WHEN v_has_dtc THEN 1 ELSE 0 END,
    timezone('utc'::text, now())
  )
  ON CONFLICT (bus_id, summary_date) DO UPDATE SET
    packet_count = public.bus_daily_summaries.packet_count + 1,
    min_odometer_km = LEAST(
      COALESCE(public.bus_daily_summaries.min_odometer_km, EXCLUDED.min_odometer_km),
      COALESCE(EXCLUDED.min_odometer_km, public.bus_daily_summaries.min_odometer_km)
    ),
    max_odometer_km = GREATEST(
      COALESCE(public.bus_daily_summaries.max_odometer_km, EXCLUDED.max_odometer_km),
      COALESCE(EXCLUDED.max_odometer_km, public.bus_daily_summaries.max_odometer_km)
    ),
    distance_km = GREATEST(
      0,
      COALESCE(
        GREATEST(
          COALESCE(public.bus_daily_summaries.max_odometer_km, EXCLUDED.max_odometer_km),
          COALESCE(EXCLUDED.max_odometer_km, public.bus_daily_summaries.max_odometer_km)
        ) - LEAST(
          COALESCE(public.bus_daily_summaries.min_odometer_km, EXCLUDED.min_odometer_km),
          COALESCE(EXCLUDED.min_odometer_km, public.bus_daily_summaries.min_odometer_km)
        ),
        0
      )
    ),
    driving_packets = public.bus_daily_summaries.driving_packets + EXCLUDED.driving_packets,
    idle_packets = public.bus_daily_summaries.idle_packets + EXCLUDED.idle_packets,
    max_speed_kmh = GREATEST(
      COALESCE(public.bus_daily_summaries.max_speed_kmh, EXCLUDED.max_speed_kmh),
      COALESCE(EXCLUDED.max_speed_kmh, public.bus_daily_summaries.max_speed_kmh)
    ),
    speed_sum_kmh = public.bus_daily_summaries.speed_sum_kmh + EXCLUDED.speed_sum_kmh,
    speed_samples = public.bus_daily_summaries.speed_samples + EXCLUDED.speed_samples,
    avg_speed_kmh = CASE
      WHEN (public.bus_daily_summaries.speed_samples + EXCLUDED.speed_samples) > 0
      THEN ROUND(
        (public.bus_daily_summaries.speed_sum_kmh + EXCLUDED.speed_sum_kmh)
        / (public.bus_daily_summaries.speed_samples + EXCLUDED.speed_samples),
        2
      )
      ELSE public.bus_daily_summaries.avg_speed_kmh
    END,
    max_rpm = GREATEST(
      COALESCE(public.bus_daily_summaries.max_rpm, EXCLUDED.max_rpm),
      COALESCE(EXCLUDED.max_rpm, public.bus_daily_summaries.max_rpm)
    ),
    max_coolant_c = GREATEST(
      COALESCE(public.bus_daily_summaries.max_coolant_c, EXCLUDED.max_coolant_c),
      COALESCE(EXCLUDED.max_coolant_c, public.bus_daily_summaries.max_coolant_c)
    ),
    min_battery_v = LEAST(
      COALESCE(public.bus_daily_summaries.min_battery_v, EXCLUDED.min_battery_v),
      COALESCE(EXCLUDED.min_battery_v, public.bus_daily_summaries.min_battery_v)
    ),
    fuel_start_pct = COALESCE(public.bus_daily_summaries.fuel_start_pct, EXCLUDED.fuel_start_pct),
    fuel_end_pct = COALESCE(EXCLUDED.fuel_end_pct, public.bus_daily_summaries.fuel_end_pct),
    overspeed_count = public.bus_daily_summaries.overspeed_count + EXCLUDED.overspeed_count,
    door_moving_count = public.bus_daily_summaries.door_moving_count + EXCLUDED.door_moving_count,
    dtc_event_count = public.bus_daily_summaries.dtc_event_count + EXCLUDED.dtc_event_count,
    updated_at = timezone('utc'::text, now());

  -- 3b. Evaluate Alert Rules
  IF v_is_door_moving THEN
    INSERT INTO public.bus_telemetry_alerts (
      bus_id, organization_id, region_id, depot_id, packet_id,
      alert_type, severity, title, description,
      metric_value, threshold_value, latitude, longitude, recorded_at
    ) VALUES (
      NEW.bus_id, NEW.organization_id, NEW.region_id, NEW.depot_id, NEW.id,
      'door_open_moving', 'critical', 'Passenger Door Open While Moving',
      format('Door detected open at %s km/h.', round(NEW.speed_kmh, 1)),
      NEW.speed_kmh, 5, NEW.latitude, NEW.longitude, NEW.recorded_at
    );
  END IF;

  IF v_is_overheating THEN
    INSERT INTO public.bus_telemetry_alerts (
      bus_id, organization_id, region_id, depot_id, packet_id,
      alert_type, severity, title, description,
      metric_value, threshold_value, latitude, longitude, recorded_at
    ) VALUES (
      NEW.bus_id, NEW.organization_id, NEW.region_id, NEW.depot_id, NEW.id,
      'overheating', 'critical', 'Engine Coolant Overheating',
      format('Coolant reached %s °C (threshold 100 °C).', round(NEW.coolant_temp_c, 1)),
      NEW.coolant_temp_c, 100, NEW.latitude, NEW.longitude, NEW.recorded_at
    );
  END IF;

  IF v_has_dtc THEN
    INSERT INTO public.bus_telemetry_alerts (
      bus_id, organization_id, region_id, depot_id, packet_id,
      alert_type, severity, title, description,
      metric_value, threshold_value, latitude, longitude, recorded_at
    ) VALUES (
      NEW.bus_id, NEW.organization_id, NEW.region_id, NEW.depot_id, NEW.id,
      'dtc_fault', 'critical', 'ECU Diagnostic Trouble Code',
      format('Active DTC code(s): %s', array_to_string(NEW.dtc_codes, ', ')),
      array_length(NEW.dtc_codes, 1), 0, NEW.latitude, NEW.longitude, NEW.recorded_at
    );
  END IF;

  IF v_is_overspeed THEN
    INSERT INTO public.bus_telemetry_alerts (
      bus_id, organization_id, region_id, depot_id, packet_id,
      alert_type, severity, title, description,
      metric_value, threshold_value, latitude, longitude, recorded_at
    ) VALUES (
      NEW.bus_id, NEW.organization_id, NEW.region_id, NEW.depot_id, NEW.id,
      'overspeed', 'warning', 'Overspeeding Threshold Exceeded',
      format('Recorded %s km/h (limit 75 km/h).', round(NEW.speed_kmh, 1)),
      NEW.speed_kmh, 75, NEW.latitude, NEW.longitude, NEW.recorded_at
    );
  END IF;

  IF v_is_low_battery THEN
    INSERT INTO public.bus_telemetry_alerts (
      bus_id, organization_id, region_id, depot_id, packet_id,
      alert_type, severity, title, description,
      metric_value, threshold_value, latitude, longitude, recorded_at
    ) VALUES (
      NEW.bus_id, NEW.organization_id, NEW.region_id, NEW.depot_id, NEW.id,
      'low_battery', 'warning', 'Low 24V Battery Voltage',
      format('Battery bus dropped to %s V (minimum 22.5 V).', round(NEW.battery_voltage, 2)),
      NEW.battery_voltage, 22.5, NEW.latitude, NEW.longitude, NEW.recorded_at
    );
  END IF;

  IF v_is_high_battery THEN
    INSERT INTO public.bus_telemetry_alerts (
      bus_id, organization_id, region_id, depot_id, packet_id,
      alert_type, severity, title, description,
      metric_value, threshold_value, latitude, longitude, recorded_at
    ) VALUES (
      NEW.bus_id, NEW.organization_id, NEW.region_id, NEW.depot_id, NEW.id,
      'high_battery', 'warning', 'High Alternator / Bus Voltage',
      format('Battery bus spiked to %s V (maximum 28.8 V).', round(NEW.battery_voltage, 2)),
      NEW.battery_voltage, 28.8, NEW.latitude, NEW.longitude, NEW.recorded_at
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trigger_process_bus_telemetry_packet_analytics ON public.bus_telemetry_packets;
CREATE TRIGGER trigger_process_bus_telemetry_packet_analytics
  AFTER INSERT ON public.bus_telemetry_packets
  FOR EACH ROW
  EXECUTE FUNCTION public.process_bus_telemetry_packet_analytics();

-- ------------------------------------------------------------------------------
-- 4. Scope-Aware RLS Policies & Realtime Publication
-- ------------------------------------------------------------------------------
ALTER TABLE public.bus_telemetry_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_daily_summaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permission scoped read bus_telemetry_alerts" ON public.bus_telemetry_alerts;
CREATE POLICY "Permission scoped read bus_telemetry_alerts"
  ON public.bus_telemetry_alerts FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_telemetry_alerts.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Permission scoped update bus_telemetry_alerts" ON public.bus_telemetry_alerts;
CREATE POLICY "Permission scoped update bus_telemetry_alerts"
  ON public.bus_telemetry_alerts FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_telemetry_alerts.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view', b.created_by)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_telemetry_alerts.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Permission scoped read bus_daily_summaries" ON public.bus_daily_summaries;
CREATE POLICY "Permission scoped read bus_daily_summaries"
  ON public.bus_daily_summaries FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_daily_summaries.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view', b.created_by)
    )
  );

ALTER TABLE public.bus_telemetry_alerts REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.bus_telemetry_alerts;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;
