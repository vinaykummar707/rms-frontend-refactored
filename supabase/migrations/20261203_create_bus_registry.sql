-- ==============================================================================
-- Migration: Bus Registry (buses & bus_cameras) + Access Registry Integration
-- Target: Supabase PostgreSQL Database
-- Requirements:
--   - Buses are registered under a depot (with organization_id & region_id)
--   - Registration number is required and unique per organization
--   - Wi-Fi IP address is optional
--   - Multiple cameras can be attached to a bus (IP + optional label, serial_number, maker)
--   - Registered in access_permissions & role_permissions for App Access Central Registry
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Buses & Bus Cameras Tables
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.buses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  region_id UUID NOT NULL REFERENCES public.regions(id) ON DELETE CASCADE,
  depot_id UUID NOT NULL REFERENCES public.depots(id) ON DELETE CASCADE,
  registration_number TEXT NOT NULL,
  wifi_ip TEXT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Ensure columns exist if a legacy public.buses table already existed
ALTER TABLE public.buses
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS region_id UUID REFERENCES public.regions(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS depot_id UUID REFERENCES public.depots(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS registration_number TEXT,
  ADD COLUMN IF NOT EXISTS wifi_ip TEXT,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Backfill organization_id and region_id from depots if buses rows pre-existed
UPDATE public.buses b
SET
  organization_id = COALESCE(b.organization_id, d.organization_id),
  region_id = COALESCE(b.region_id, d.region_id)
FROM public.depots d
WHERE b.depot_id = d.id
  AND (b.organization_id IS NULL OR b.region_id IS NULL);

-- Ensure defaults and relax legacy NOT NULL constraints (e.g. bus_code) on pre-existing public.buses
ALTER TABLE public.buses
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN active SET DEFAULT true,
  ALTER COLUMN created_at SET DEFAULT timezone('utc'::text, now()),
  ALTER COLUMN updated_at SET DEFAULT timezone('utc'::text, now());

DO $$
DECLARE
  v_col TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'buses' AND column_name = 'bus_code'
  ) THEN
    UPDATE public.buses
    SET registration_number = COALESCE(registration_number, bus_code)
    WHERE registration_number IS NULL AND bus_code IS NOT NULL;
  END IF;

  FOR v_col IN
    SELECT a.attname
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'buses'
      AND a.attnum > 0
      AND NOT a.attisdropped
      AND a.attnotnull = true
      AND a.attname NOT IN (
        'id',
        'organization_id',
        'region_id',
        'depot_id',
        'registration_number',
        'active',
        'created_at',
        'updated_at'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.buses ALTER COLUMN %I DROP NOT NULL', v_col);
  END LOOP;
END $$;

-- Unique registration number per organization (case-insensitive & trimmed)
CREATE UNIQUE INDEX IF NOT EXISTS idx_buses_org_registration_unique
  ON public.buses (organization_id, upper(trim(registration_number)))
  WHERE organization_id IS NOT NULL AND registration_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_buses_organization_id ON public.buses (organization_id);
CREATE INDEX IF NOT EXISTS idx_buses_region_id ON public.buses (region_id);
CREATE INDEX IF NOT EXISTS idx_buses_depot_id ON public.buses (depot_id);

CREATE TABLE IF NOT EXISTS public.bus_cameras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  camera_ip TEXT NOT NULL,
  label TEXT NULL,
  serial_number TEXT NULL,
  maker TEXT NULL,
  display_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.bus_cameras
  ADD COLUMN IF NOT EXISTS bus_id UUID REFERENCES public.buses(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS camera_ip TEXT,
  ADD COLUMN IF NOT EXISTS label TEXT,
  ADD COLUMN IF NOT EXISTS serial_number TEXT,
  ADD COLUMN IF NOT EXISTS maker TEXT,
  ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Prevent duplicate camera IPs on the same bus
CREATE UNIQUE INDEX IF NOT EXISTS idx_bus_cameras_bus_ip_unique
  ON public.bus_cameras (bus_id, trim(camera_ip));

CREATE INDEX IF NOT EXISTS idx_bus_cameras_bus_id ON public.bus_cameras (bus_id);

-- Automatic updated_at triggers
CREATE OR REPLACE FUNCTION public.handle_bus_registry_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_buses_updated_at ON public.buses;
CREATE TRIGGER trigger_buses_updated_at
  BEFORE UPDATE ON public.buses
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_bus_registry_updated_at();

DROP TRIGGER IF EXISTS trigger_bus_cameras_updated_at ON public.bus_cameras;
CREATE TRIGGER trigger_bus_cameras_updated_at
  BEFORE UPDATE ON public.bus_cameras
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_bus_registry_updated_at();

-- ------------------------------------------------------------------------------
-- 2. Register Bus Permissions in App Access Central Registry
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.access_permissions') IS NOT NULL THEN
    INSERT INTO public.access_permissions (
      key,
      category,
      label,
      required_modules,
      module_match_mode,
      required_features,
      description
    )
    VALUES
      (
        'buses.view',
        'bus',
        'View Bus Registry',
        '{"PIS","PAS","ITMS"}',
        'any',
        '{}',
        'View depot-scoped bus fleet registry, Wi-Fi IPs, and attached cameras'
      ),
      (
        'buses.manage',
        'bus',
        'Manage Bus Registry',
        '{"PIS","PAS","ITMS"}',
        'any',
        '{}',
        'Create, edit, and delete buses and attached camera IP configurations under a depot'
      )
    ON CONFLICT (key) DO UPDATE SET
      category = EXCLUDED.category,
      label = EXCLUDED.label,
      required_modules = EXCLUDED.required_modules,
      module_match_mode = EXCLUDED.module_match_mode,
      required_features = EXCLUDED.required_features,
      description = EXCLUDED.description;
  END IF;

  IF to_regclass('public.role_permissions') IS NOT NULL THEN
    WITH bus_role_matrix(role_slug, perm_key, scope_val) AS (
      VALUES
        ('master', 'buses.view', 'global'),
        ('master', 'buses.manage', 'global'),
        ('organization_admin', 'buses.view', 'org'),
        ('organization_admin', 'buses.manage', 'org'),
        ('region_admin', 'buses.view', 'region'),
        ('region_admin', 'buses.manage', 'region'),
        ('depot_admin', 'buses.view', 'depot'),
        ('depot_admin', 'buses.manage', 'depot')
    )
    INSERT INTO public.role_permissions (role_id, permission_key, enabled, scope)
    SELECT
      r.id,
      ap.key,
      CASE WHEN rm.perm_key IS NOT NULL THEN true ELSE false END AS enabled,
      COALESCE(rm.scope_val, 'none') AS scope
    FROM public.roles r
    CROSS JOIN public.access_permissions ap
    LEFT JOIN bus_role_matrix rm
      ON (
        (rm.role_slug = 'master' AND lower(r.name) IN ('master', 'super_admin', 'super admin'))
        OR lower(r.name) = rm.role_slug
      )
      AND rm.perm_key = ap.key
    WHERE ap.key IN ('buses.view', 'buses.manage')
      AND lower(r.name) NOT IN ('guest', 'area_admin')
    ON CONFLICT (role_id, permission_key) DO NOTHING;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. Scope-Aware Row Level Security (RLS)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_can_access_bus_scope(
  p_org_id UUID,
  p_region_id UUID,
  p_depot_id UUID,
  p_permission TEXT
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

  SELECT u.organization_id, u.region_id, u.depot_id, u.role_id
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
      RETURN v_user.organization_id = p_org_id;
    WHEN 'region' THEN
      RETURN v_user.organization_id = p_org_id
         AND v_user.region_id = p_region_id;
    WHEN 'depot' THEN
      RETURN v_user.organization_id = p_org_id
         AND v_user.depot_id = p_depot_id;
    ELSE
      RETURN false;
  END CASE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.auth_can_access_bus_scope(UUID, UUID, UUID, TEXT) TO authenticated;

ALTER TABLE public.buses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bus_cameras ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permission scoped read buses" ON public.buses;
CREATE POLICY "Permission scoped read buses"
  ON public.buses FOR SELECT TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.view')
  );

DROP POLICY IF EXISTS "Permission scoped insert buses" ON public.buses;
CREATE POLICY "Permission scoped insert buses"
  ON public.buses FOR INSERT TO authenticated
  WITH CHECK (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage')
  );

DROP POLICY IF EXISTS "Permission scoped update buses" ON public.buses;
CREATE POLICY "Permission scoped update buses"
  ON public.buses FOR UPDATE TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage')
  )
  WITH CHECK (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage')
  );

DROP POLICY IF EXISTS "Permission scoped delete buses" ON public.buses;
CREATE POLICY "Permission scoped delete buses"
  ON public.buses FOR DELETE TO authenticated
  USING (
    public.auth_can_access_bus_scope(organization_id, region_id, depot_id, 'buses.manage')
  );

DROP POLICY IF EXISTS "Permission scoped read bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped read bus_cameras"
  ON public.bus_cameras FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.view')
    )
  );

DROP POLICY IF EXISTS "Permission scoped insert bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped insert bus_cameras"
  ON public.bus_cameras FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage')
    )
  );

DROP POLICY IF EXISTS "Permission scoped update bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped update bus_cameras"
  ON public.bus_cameras FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage')
    )
  );

DROP POLICY IF EXISTS "Permission scoped delete bus_cameras" ON public.bus_cameras;
CREATE POLICY "Permission scoped delete bus_cameras"
  ON public.bus_cameras FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.buses b
      WHERE b.id = bus_cameras.bus_id
        AND public.auth_can_access_bus_scope(b.organization_id, b.region_id, b.depot_id, 'buses.manage')
    )
  );
