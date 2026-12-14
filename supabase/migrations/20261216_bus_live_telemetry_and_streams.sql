-- ==============================================================================
-- Migration: Bus Live Location, CAN Packet Telemetry & Camera Streams (ITMS)
-- Target: Supabase PostgreSQL Database
-- Requirements:
--   1. Add hardware device_id / device_secret on public.buses
--   2. Add browser-playable stream_url / stream_protocol / stream_status on public.bus_cameras
--   3. Create append-only public.bus_telemetry_packets for CAN + GPS packet history
--   4. Create 1-row-per-bus public.bus_telemetry_latest synced via trigger for O(N) live maps
--   5. Enable scope-aware RLS via auth_can_access_bus_scope & enable Supabase Realtime
--   6. Add secure RPC ingest_bus_can_packet(device_id, device_secret, packet)
--   7. Seed 'itms_live_telemetry' under ITMS in App Access Central Registry
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Extend public.buses & public.bus_cameras
-- ------------------------------------------------------------------------------
ALTER TABLE public.buses
  ADD COLUMN IF NOT EXISTS device_id TEXT NULL,
  ADD COLUMN IF NOT EXISTS device_secret TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_buses_device_id_unique
  ON public.buses (upper(trim(device_id)))
  WHERE device_id IS NOT NULL AND trim(device_id) <> '';

ALTER TABLE public.bus_cameras
  ADD COLUMN IF NOT EXISTS stream_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS stream_protocol TEXT NOT NULL DEFAULT 'hls',
  ADD COLUMN IF NOT EXISTS stream_status TEXT NOT NULL DEFAULT 'unknown';

ALTER TABLE public.bus_cameras
  DROP CONSTRAINT IF EXISTS bus_cameras_stream_protocol_check,
  ADD CONSTRAINT bus_cameras_stream_protocol_check
    CHECK (stream_protocol IN ('hls', 'mjpeg', 'webrtc', 'iframe'));

ALTER TABLE public.bus_cameras
  DROP CONSTRAINT IF EXISTS bus_cameras_stream_status_check,
  ADD CONSTRAINT bus_cameras_stream_status_check
    CHECK (stream_status IN ('online', 'offline', 'unknown'));

-- ------------------------------------------------------------------------------
-- 2. Append-only Telemetry Packets Table (GPS + CAN Bus History)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bus_telemetry_packets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  region_id UUID NOT NULL REFERENCES public.regions(id) ON DELETE CASCADE,
  depot_id UUID NOT NULL REFERENCES public.depots(id) ON DELETE CASCADE,
  packet_seq BIGINT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  latitude DOUBLE PRECISION NULL,
  longitude DOUBLE PRECISION NULL,
  speed_kmh NUMERIC(6,2) NULL,
  heading_deg NUMERIC(5,1) NULL,
  satellites SMALLINT NULL,
  ignition_on BOOLEAN NULL,
  engine_rpm INTEGER NULL,
  coolant_temp_c NUMERIC(5,1) NULL,
  fuel_level_pct NUMERIC(5,2) NULL,
  battery_voltage NUMERIC(5,2) NULL,
  odometer_km NUMERIC(12,2) NULL,
  door_open BOOLEAN NULL,
  dtc_codes TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  can_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  raw_packet TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_bus_telemetry_packets_bus_recorded
  ON public.bus_telemetry_packets (bus_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_bus_telemetry_packets_depot_recorded
  ON public.bus_telemetry_packets (depot_id, recorded_at DESC);

-- ------------------------------------------------------------------------------
-- 3. Latest Bus Telemetry Snapshot Table (1 Row Per Bus for Live Map & Realtime)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bus_telemetry_latest (
  bus_id UUID PRIMARY KEY REFERENCES public.buses(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  region_id UUID NOT NULL REFERENCES public.regions(id) ON DELETE CASCADE,
  depot_id UUID NOT NULL REFERENCES public.depots(id) ON DELETE CASCADE,
  last_packet_id UUID NULL REFERENCES public.bus_telemetry_packets(id) ON DELETE SET NULL,
  packet_seq BIGINT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  latitude DOUBLE PRECISION NULL,
  longitude DOUBLE PRECISION NULL,
  speed_kmh NUMERIC(6,2) NULL,
  heading_deg NUMERIC(5,1) NULL,
  satellites SMALLINT NULL,
  ignition_on BOOLEAN NULL,
  engine_rpm INTEGER NULL,
  coolant_temp_c NUMERIC(5,1) NULL,
  fuel_level_pct NUMERIC(5,2) NULL,
  battery_voltage NUMERIC(5,2) NULL,
  odometer_km NUMERIC(12,2) NULL,
  door_open BOOLEAN NULL,
  dtc_codes TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  can_payload JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_bus_telemetry_latest_depot_id
  ON public.bus_telemetry_latest (depot_id);

CREATE INDEX IF NOT EXISTS idx_bus_telemetry_latest_org_id
  ON public.bus_telemetry_latest (organization_id);

-- Automatically keep bus_telemetry_latest synchronized on packet insert
CREATE OR REPLACE FUNCTION public.sync_bus_telemetry_latest()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.bus_telemetry_latest (
    bus_id,
    organization_id,
    region_id,
    depot_id,
    last_packet_id,
    packet_seq,
    recorded_at,
    received_at,
    latitude,
    longitude,
    speed_kmh,
    heading_deg,
    satellites,
    ignition_on,
    engine_rpm,
    coolant_temp_c,
    fuel_level_pct,
    battery_voltage,
    odometer_km,
    door_open,
    dtc_codes,
    can_payload
  )
  VALUES (
    NEW.bus_id,
    NEW.organization_id,
    NEW.region_id,
    NEW.depot_id,
    NEW.id,
    NEW.packet_seq,
    NEW.recorded_at,
    NEW.received_at,
    NEW.latitude,
    NEW.longitude,
    NEW.speed_kmh,
    NEW.heading_deg,
    NEW.satellites,
    NEW.ignition_on,
    NEW.engine_rpm,
    NEW.coolant_temp_c,
    NEW.fuel_level_pct,
    NEW.battery_voltage,
    NEW.odometer_km,
    NEW.door_open,
    COALESCE(NEW.dtc_codes, '{}'::TEXT[]),
    COALESCE(NEW.can_payload, '{}'::JSONB)
  )
  ON CONFLICT (bus_id) DO UPDATE SET
    organization_id = EXCLUDED.organization_id,
    region_id = EXCLUDED.region_id,
    depot_id = EXCLUDED.depot_id,
    last_packet_id = EXCLUDED.last_packet_id,
    packet_seq = EXCLUDED.packet_seq,
    recorded_at = EXCLUDED.recorded_at,
    received_at = EXCLUDED.received_at,
    latitude = COALESCE(EXCLUDED.latitude, public.bus_telemetry_latest.latitude),
    longitude = COALESCE(EXCLUDED.longitude, public.bus_telemetry_latest.longitude),
    speed_kmh = EXCLUDED.speed_kmh,
    heading_deg = COALESCE(EXCLUDED.heading_deg, public.bus_telemetry_latest.heading_deg),
    satellites = EXCLUDED.satellites,
    ignition_on = EXCLUDED.ignition_on,
    engine_rpm = EXCLUDED.engine_rpm,
    coolant_temp_c = EXCLUDED.coolant_temp_c,
    fuel_level_pct = EXCLUDED.fuel_level_pct,
    battery_voltage = EXCLUDED.battery_voltage,
    odometer_km = COALESCE(EXCLUDED.odometer_km, public.bus_telemetry_latest.odometer_km),
    door_open = EXCLUDED.door_open,
    dtc_codes = EXCLUDED.dtc_codes,
    can_payload = EXCLUDED.can_payload
  WHERE public.bus_telemetry_latest.recorded_at <= EXCLUDED.recorded_at;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trigger_sync_bus_telemetry_latest ON public.bus_telemetry_packets;
CREATE TRIGGER trigger_sync_bus_telemetry_latest
  AFTER INSERT ON public.bus_telemetry_packets
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_bus_telemetry_latest();

-- ------------------------------------------------------------------------------
-- 4. Hardware Ingestion RPC (Device Auth Without Service Role Key)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ingest_bus_can_packet(
  p_device_id TEXT,
  p_device_secret TEXT,
  p_packet JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bus RECORD;
  v_packet_id UUID;
  v_dtc TEXT[];
BEGIN
  IF NULLIF(trim(COALESCE(p_device_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'device_id is required';
  END IF;

  SELECT id, organization_id, region_id, depot_id, device_secret, active
  INTO v_bus
  FROM public.buses
  WHERE upper(trim(device_id)) = upper(trim(p_device_id))
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown bus device_id';
  END IF;

  IF v_bus.device_secret IS NOT NULL AND v_bus.device_secret <> COALESCE(p_device_secret, '') THEN
    RAISE EXCEPTION 'Invalid device credentials';
  END IF;

  IF jsonb_typeof(p_packet -> 'dtc_codes') = 'array' THEN
    SELECT COALESCE(array_agg(val), '{}'::TEXT[])
    INTO v_dtc
    FROM jsonb_array_elements_text(p_packet -> 'dtc_codes') AS val;
  ELSE
    v_dtc := '{}'::TEXT[];
  END IF;

  INSERT INTO public.bus_telemetry_packets (
    bus_id,
    organization_id,
    region_id,
    depot_id,
    packet_seq,
    recorded_at,
    latitude,
    longitude,
    speed_kmh,
    heading_deg,
    satellites,
    ignition_on,
    engine_rpm,
    coolant_temp_c,
    fuel_level_pct,
    battery_voltage,
    odometer_km,
    door_open,
    dtc_codes,
    can_payload,
    raw_packet
  )
  VALUES (
    v_bus.id,
    v_bus.organization_id,
    v_bus.region_id,
    v_bus.depot_id,
    NULLIF(p_packet ->> 'packet_seq', '')::BIGINT,
    COALESCE(NULLIF(p_packet ->> 'recorded_at', '')::TIMESTAMPTZ, timezone('utc'::text, now())),
    NULLIF(p_packet ->> 'latitude', '')::DOUBLE PRECISION,
    NULLIF(p_packet ->> 'longitude', '')::DOUBLE PRECISION,
    NULLIF(p_packet ->> 'speed_kmh', '')::NUMERIC(6,2),
    NULLIF(p_packet ->> 'heading_deg', '')::NUMERIC(5,1),
    NULLIF(p_packet ->> 'satellites', '')::SMALLINT,
    NULLIF(p_packet ->> 'ignition_on', '')::BOOLEAN,
    NULLIF(p_packet ->> 'engine_rpm', '')::INTEGER,
    NULLIF(p_packet ->> 'coolant_temp_c', '')::NUMERIC(5,1),
    NULLIF(p_packet ->> 'fuel_level_pct', '')::NUMERIC(5,2),
    NULLIF(p_packet ->> 'battery_voltage', '')::NUMERIC(5,2),
    NULLIF(p_packet ->> 'odometer_km', '')::NUMERIC(12,2),
    NULLIF(p_packet ->> 'door_open', '')::BOOLEAN,
    v_dtc,
    COALESCE(p_packet -> 'can_payload', '{}'::JSONB),
    p_packet ->> 'raw_packet'
  )
  RETURNING id INTO v_packet_id;

  RETURN v_packet_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ingest_bus_can_packet(TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ingest_bus_can_packet(TEXT, TEXT, JSONB) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. Scope-Aware Row Level Security (RLS) & Realtime Publication
-- ------------------------------------------------------------------------------
ALTER TABLE public.bus_telemetry_packets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_telemetry_latest ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permission scoped read bus_telemetry_packets" ON public.bus_telemetry_packets;
CREATE POLICY "Permission scoped read bus_telemetry_packets"
  ON public.bus_telemetry_packets FOR SELECT TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.view')
  );

DROP POLICY IF EXISTS "Admin scoped insert bus_telemetry_packets" ON public.bus_telemetry_packets;
CREATE POLICY "Admin scoped insert bus_telemetry_packets"
  ON public.bus_telemetry_packets FOR INSERT TO authenticated
  WITH CHECK (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage')
  );

DROP POLICY IF EXISTS "Permission scoped read bus_telemetry_latest" ON public.bus_telemetry_latest;
CREATE POLICY "Permission scoped read bus_telemetry_latest"
  ON public.bus_telemetry_latest FOR SELECT TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.view')
  );

ALTER TABLE public.bus_telemetry_latest REPLICA IDENTITY FULL;
ALTER TABLE public.bus_telemetry_packets REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.bus_telemetry_latest;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.bus_telemetry_packets;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- ------------------------------------------------------------------------------
-- 6. Seed ITMS Sub-Feature Flag in App Access Central Registry
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.feature_flags') IS NOT NULL THEN
    INSERT INTO public.feature_flags (
      key,
      parent_module,
      default_for_org,
      default_for_regular,
      description
    )
    VALUES (
      'itms_live_telemetry',
      'ITMS',
      true,
      false,
      'Real-time bus location map, CAN bus telemetry packets, and live camera stream viewer'
    )
    ON CONFLICT (key) DO UPDATE SET
      parent_module = EXCLUDED.parent_module,
      default_for_org = EXCLUDED.default_for_org,
      default_for_regular = EXCLUDED.default_for_regular,
      description = EXCLUDED.description;
  END IF;

  IF to_regclass('public.organization_features') IS NOT NULL THEN
    INSERT INTO public.organization_features (organization_id, feature_key, enabled)
    SELECT o.id, 'itms_live_telemetry', COALESCE(o."ITMS", false)
    FROM public.organizations o
    ON CONFLICT (organization_id, feature_key) DO NOTHING;
  END IF;
END $$;
