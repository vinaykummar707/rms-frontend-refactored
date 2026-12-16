-- ==============================================================================
-- Migration: Personal Bus Registry & Live Telemetry for Regular Customers ('own')
-- Goals:
--   1. Allow standalone Regular Customers (organization_id/region_id/depot_id NULL)
--      to register and manage personal buses & attached cameras via created_by.
--   2. Add per-user unique registration constraint alongside existing per-org
--      registration constraint.
--   3. Support 'own' scope in auth_can_access_bus_scope() across buses,
--      bus_cameras, bus_telemetry_packets, and bus_telemetry_latest.
--   4. Allow telemetry tables & ingest RPC to work when org/region/depot are NULL.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Relax Hierarchy NOT NULL Constraints & Index created_by
-- ------------------------------------------------------------------------------
ALTER TABLE public.buses
  ALTER COLUMN organization_id DROP NOT NULL,
  ALTER COLUMN region_id DROP NOT NULL,
  ALTER COLUMN depot_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_buses_created_by
  ON public.buses (created_by);

CREATE UNIQUE INDEX IF NOT EXISTS idx_buses_personal_registration_unique
  ON public.buses (created_by, upper(trim(registration_number)))
  WHERE organization_id IS NULL
    AND created_by IS NOT NULL
    AND registration_number IS NOT NULL;

-- Relax hierarchy NOT NULL on telemetry tables so standalone personal buses can report packets
ALTER TABLE public.bus_telemetry_packets
  ALTER COLUMN organization_id DROP NOT NULL,
  ALTER COLUMN region_id DROP NOT NULL,
  ALTER COLUMN depot_id DROP NOT NULL;

ALTER TABLE public.bus_telemetry_latest
  ALTER COLUMN organization_id DROP NOT NULL,
  ALTER COLUMN region_id DROP NOT NULL,
  ALTER COLUMN depot_id DROP NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. Extend auth_can_access_bus_scope() with Optional p_created_by & 'own' Scope
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_can_access_bus_scope(
  p_org_id UUID,
  p_region_id UUID,
  p_depot_id UUID,
  p_permission TEXT,
  p_created_by UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
  v_user RECORD;
  v_scope TEXT;
  v_enabled BOOLEAN;
BEGIN
  IF public.auth_is_super_admin() THEN
    RETURN true;
  END IF;

  SELECT u.id, u.user_id, u.organization_id, u.region_id, u.depot_id, u.role_id
  INTO v_user
  FROM public.users u
  WHERE u.user_id = auth.uid()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT rp.enabled, rp.scope
  INTO v_enabled, v_scope
  FROM public.role_permissions rp
  WHERE rp.role_id = v_user.role_id
    AND rp.permission_key = p_permission
  LIMIT 1;

  IF NOT COALESCE(v_enabled, false) OR COALESCE(v_scope, 'none') = 'none' THEN
    RETURN false;
  END IF;

  CASE v_scope
    WHEN 'global' THEN
      RETURN true;
    WHEN 'org' THEN
      RETURN p_org_id IS NOT NULL AND v_user.organization_id = p_org_id;
    WHEN 'region' THEN
      RETURN p_org_id IS NOT NULL
         AND p_region_id IS NOT NULL
         AND v_user.organization_id = p_org_id
         AND v_user.region_id = p_region_id;
    WHEN 'depot' THEN
      RETURN p_org_id IS NOT NULL
         AND p_depot_id IS NOT NULL
         AND v_user.organization_id = p_org_id
         AND v_user.depot_id = p_depot_id;
    WHEN 'own' THEN
      RETURN p_org_id IS NULL
         AND p_depot_id IS NULL
         AND p_created_by IS NOT NULL
         AND (p_created_by = auth.uid() OR p_created_by = v_user.id);
    ELSE
      RETURN false;
  END CASE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.auth_can_access_bus_scope(UUID, UUID, UUID, TEXT, UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. Update RLS Policies for buses, bus_cameras & Telemetry Tables
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Permission scoped read buses" ON public.buses;
CREATE POLICY "Permission scoped read buses"
  ON public.buses FOR SELECT TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.view', created_by)
  );

DROP POLICY IF EXISTS "Permission scoped insert buses" ON public.buses;
CREATE POLICY "Permission scoped insert buses"
  ON public.buses FOR INSERT TO authenticated
  WITH CHECK (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage', created_by)
  );

DROP POLICY IF EXISTS "Permission scoped update buses" ON public.buses;
CREATE POLICY "Permission scoped update buses"
  ON public.buses FOR UPDATE TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage', created_by)
  )
  WITH CHECK (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage', created_by)
  );

DROP POLICY IF EXISTS "Permission scoped delete buses" ON public.buses;
CREATE POLICY "Permission scoped delete buses"
  ON public.buses FOR DELETE TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage', created_by)
  );

DROP POLICY IF EXISTS "Permission scoped read bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped read bus_cameras"
  ON public.bus_cameras FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Permission scoped insert bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped insert bus_cameras"
  ON public.bus_cameras FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Permission scoped update bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped update bus_cameras"
  ON public.bus_cameras FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage', b.created_by)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Permission scoped delete bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped delete bus_cameras"
  ON public.bus_cameras FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Permission scoped read bus_telemetry_packets" ON public.bus_telemetry_packets;
CREATE POLICY "Permission scoped read bus_telemetry_packets"
  ON public.bus_telemetry_packets FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_telemetry_packets.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Admin scoped insert bus_telemetry_packets" ON public.bus_telemetry_packets;
CREATE POLICY "Admin scoped insert bus_telemetry_packets"
  ON public.bus_telemetry_packets FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_telemetry_packets.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage', b.created_by)
    )
  );

DROP POLICY IF EXISTS "Permission scoped read bus_telemetry_latest" ON public.bus_telemetry_latest;
CREATE POLICY "Permission scoped read bus_telemetry_latest"
  ON public.bus_telemetry_latest FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_telemetry_latest.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view', b.created_by)
    )
  );
