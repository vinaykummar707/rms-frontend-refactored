-- ==============================================================================
-- Migration: Bus Route Assignments (Many-to-Many) + Feature Toggle + Access
--            Registry + Maintenance Mode Seed + Bulk Atomic RPC
-- Target: Supabase PostgreSQL Database
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Junction Table: public.bus_route_assignments
--    - Each bus can have 0, 1, or many routes assigned
--    - Each route can be assigned to 0, 1, or many buses
--    - Unique (bus_id, route_id) prevents duplicate links
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bus_route_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bus_id UUID NOT NULL REFERENCES public.buses(id) ON DELETE CASCADE,
  route_id UUID NOT NULL REFERENCES public.routes(id) ON DELETE CASCADE,
  organization_id UUID NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  region_id UUID NULL REFERENCES public.regions(id) ON DELETE CASCADE,
  depot_id UUID NULL REFERENCES public.depots(id) ON DELETE CASCADE,
  display_order INT NOT NULL DEFAULT 0,
  notes TEXT NULL,
  assigned_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_bus_route_assignments_bus_route UNIQUE (bus_id, route_id)
);

CREATE INDEX IF NOT EXISTS idx_bus_route_assignments_bus_id
  ON public.bus_route_assignments (bus_id);
CREATE INDEX IF NOT EXISTS idx_bus_route_assignments_route_id
  ON public.bus_route_assignments (route_id);
CREATE INDEX IF NOT EXISTS idx_bus_route_assignments_depot_id
  ON public.bus_route_assignments (depot_id);
CREATE INDEX IF NOT EXISTS idx_bus_route_assignments_org_id
  ON public.bus_route_assignments (organization_id);

-- ------------------------------------------------------------------------------
-- 2. Integrity Trigger: Enforce Bus <-> Route Scope Parity & Auto-Populate Hierarchy
--    - STU bus (depot_id NOT NULL) can ONLY be assigned STU routes in the same depot/org
--    - Personal bus (depot_id NULL, org NULL) can ONLY be assigned personal routes
--      belonging to the same owner
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_bus_route_assignment_scope()
RETURNS TRIGGER AS $$
DECLARE
  v_bus RECORD;
  v_route RECORD;
  v_bus_depot TEXT;
  v_bus_org TEXT;
  v_route_depot TEXT;
  v_route_org TEXT;
  v_bus_owner_auth TEXT;
  v_bus_owner_profile TEXT;
  v_route_owner_auth TEXT;
  v_route_owner_profile TEXT;
BEGIN
  SELECT id, organization_id, region_id, depot_id, created_by
  INTO v_bus
  FROM public.buses
  WHERE id = NEW.bus_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target bus (%) does not exist.', NEW.bus_id;
  END IF;

  SELECT id, organization_id, depot_id, created_by
  INTO v_route
  FROM public.routes
  WHERE id = NEW.route_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target route (%) does not exist.', NEW.route_id;
  END IF;

  v_bus_depot := NULLIF(trim(COALESCE(v_bus.depot_id::text, '')), '');
  v_bus_org := NULLIF(trim(COALESCE(v_bus.organization_id::text, '')), '');
  v_route_depot := NULLIF(trim(COALESCE(v_route.depot_id::text, '')), '');
  v_route_org := NULLIF(trim(COALESCE(v_route.organization_id::text, '')), '');

  -- Enforce STU depot parity vs Regular personal ownership parity
  IF v_bus_depot IS NOT NULL THEN
    IF v_route_depot IS DISTINCT FROM v_bus_depot
       OR v_route_org IS DISTINCT FROM v_bus_org THEN
      RAISE EXCEPTION 'Cannot assign route (%) to bus (%): bus and route must belong to the same organization and depot.',
        NEW.route_id, NEW.bus_id;
    END IF;
  ELSE
    -- Personal / Regular Customer scope
    IF v_route_depot IS NOT NULL OR v_route_org IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot assign an organization depot route (%) to a personal bus (%).',
        NEW.route_id, NEW.bus_id;
    END IF;

    -- Resolve canonical user ids (handles both auth.users.id and public.users.id, UUID or TEXT)
    SELECT u.user_id::text, u.id::text INTO v_bus_owner_auth, v_bus_owner_profile
    FROM public.users u
    WHERE u.user_id::text = NULLIF(trim(COALESCE(v_bus.created_by::text, '')), '')
       OR u.id::text = NULLIF(trim(COALESCE(v_bus.created_by::text, '')), '')
    LIMIT 1;

    SELECT u.user_id::text, u.id::text INTO v_route_owner_auth, v_route_owner_profile
    FROM public.users u
    WHERE u.user_id::text = NULLIF(trim(COALESCE(v_route.created_by::text, '')), '')
       OR u.id::text = NULLIF(trim(COALESCE(v_route.created_by::text, '')), '')
    LIMIT 1;

    IF NULLIF(trim(COALESCE(v_bus.created_by::text, '')), '') IS DISTINCT FROM NULLIF(trim(COALESCE(v_route.created_by::text, '')), '')
       AND (v_bus_owner_profile IS NULL OR v_bus_owner_profile IS DISTINCT FROM v_route_owner_profile)
       AND (v_bus_owner_auth IS NULL OR v_bus_owner_auth IS DISTINCT FROM v_route_owner_auth) THEN
      RAISE EXCEPTION 'Cannot assign route (%) to bus (%): personal bus and route must belong to the same customer.',
        NEW.route_id, NEW.bus_id;
    END IF;
  END IF;

  -- Always derive denormalized hierarchy columns from authoritative bus row
  NEW.organization_id := v_bus.organization_id;
  NEW.region_id := v_bus.region_id;
  NEW.depot_id := v_bus.depot_id;
  NEW.updated_at := timezone('utc'::text, now());

  IF TG_OP = 'INSERT' AND NEW.assigned_by IS NULL AND auth.uid() IS NOT NULL THEN
    NEW.assigned_by := auth.uid();
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_validate_bus_route_assignment_scope ON public.bus_route_assignments;
CREATE TRIGGER trg_validate_bus_route_assignment_scope
  BEFORE INSERT OR UPDATE ON public.bus_route_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_bus_route_assignment_scope();

-- ------------------------------------------------------------------------------
-- 3. Register Feature Flag: 'route_assignments' (Organizations & Regular Customers)
-- ------------------------------------------------------------------------------
INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description)
VALUES (
  'route_assignments',
  NULL,
  true,
  true,
  'Assign multiple routes to multiple buses for streamlined fleet export and bus-targeted Wi-Fi transfer'
)
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description;

-- Backfill per-organization feature rows
INSERT INTO public.organization_features (organization_id, feature_key, enabled)
SELECT o.id, 'route_assignments', true
FROM public.organizations o
ON CONFLICT (organization_id, feature_key) DO NOTHING;

-- Backfill per-user feature overrides for existing Regular Customers
INSERT INTO public.user_feature_overrides (user_id, feature_key, enabled)
SELECT u.id, 'route_assignments', true
FROM public.users u
LEFT JOIN public.roles r ON r.id = u.role_id
WHERE u.customer_type = 'regular'
   OR lower(COALESCE(r.name, '')) = 'user'
   OR (u.organization_id IS NULL AND lower(COALESCE(r.name, '')) NOT IN ('master', 'super_admin', 'super admin'))
ON CONFLICT (user_id, feature_key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 4. Register Permissions in App Access Central Registry
-- ------------------------------------------------------------------------------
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
    'route_assignments.view',
    'route',
    'View Route Assignments',
    '{"PIS","PAS","ITMS"}',
    'any',
    '{"route_assignments"}',
    'View bus-to-route assignments and export/transfer assigned route bundles'
  ),
  (
    'route_assignments.manage',
    'route',
    'Manage Route Assignments',
    '{"PIS","PAS","ITMS"}',
    'any',
    '{"route_assignments"}',
    'Assign, update, bulk-assign, and remove routes on scoped buses'
  )
ON CONFLICT (key) DO UPDATE SET
  category = EXCLUDED.category,
  label = EXCLUDED.label,
  required_modules = EXCLUDED.required_modules,
  module_match_mode = EXCLUDED.module_match_mode,
  required_features = EXCLUDED.required_features,
  description = EXCLUDED.description;

-- Seed default Role Permissions for all 5 active roles
WITH assignment_role_matrix(role_slug, perm_key, scope_val) AS (
  VALUES
    ('master', 'route_assignments.view', 'global'),
    ('master', 'route_assignments.manage', 'global'),
    ('organization_admin', 'route_assignments.view', 'org'),
    ('organization_admin', 'route_assignments.manage', 'org'),
    ('region_admin', 'route_assignments.view', 'region'),
    ('region_admin', 'route_assignments.manage', 'region'),
    ('depot_admin', 'route_assignments.view', 'depot'),
    ('depot_admin', 'route_assignments.manage', 'depot'),
    ('user', 'route_assignments.view', 'own'),
    ('user', 'route_assignments.manage', 'own')
)
INSERT INTO public.role_permissions (role_id, permission_key, enabled, scope)
SELECT
  r.id,
  ap.key,
  true,
  rm.scope_val
FROM assignment_role_matrix rm
JOIN public.roles r
  ON (
    (rm.role_slug = 'master' AND lower(r.name) IN ('master', 'super_admin', 'super admin'))
    OR lower(r.name) = rm.role_slug
  )
JOIN public.access_permissions ap ON ap.key = rm.perm_key
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- Ensure Regular Customers ('user') also have 'own' access to Bus Registry if currently 'none'
-- so they can register and select personal buses for Route Assignments
WITH regular_bus_matrix(role_slug, perm_key, scope_val) AS (
  VALUES
    ('user', 'buses.view', 'own'),
    ('user', 'buses.manage', 'own')
)
INSERT INTO public.role_permissions (role_id, permission_key, enabled, scope)
SELECT r.id, ap.key, true, rm.scope_val
FROM regular_bus_matrix rm
JOIN public.roles r ON lower(r.name) = rm.role_slug
JOIN public.access_permissions ap ON ap.key = rm.perm_key
ON CONFLICT (role_id, permission_key) DO UPDATE SET
  enabled = CASE
    WHEN public.role_permissions.scope = 'none' THEN true
    ELSE public.role_permissions.enabled
  END,
  scope = CASE
    WHEN public.role_permissions.scope = 'none' THEN EXCLUDED.scope
    ELSE public.role_permissions.scope
  END,
  updated_at = timezone('utc'::text, now());

-- ------------------------------------------------------------------------------
-- 5. Scope- & Feature-Aware RLS Helper + Policies on bus_route_assignments
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_can_access_route_assignment(
  p_bus_id UUID,
  p_permission TEXT
)
RETURNS BOOLEAN AS $$
DECLARE
  v_user RECORD;
  v_bus RECORD;
  v_scope TEXT;
  v_enabled BOOLEAN;
  v_feature_enabled BOOLEAN;
BEGIN
  IF public.auth_is_super_admin() THEN
    RETURN true;
  END IF;

  SELECT u.id, u.user_id, u.organization_id, u.region_id, u.depot_id, u.role_id, u.customer_type
  INTO v_user
  FROM public.users u
  WHERE u.user_id = auth.uid()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Check role permission
  SELECT rp.enabled, rp.scope
  INTO v_enabled, v_scope
  FROM public.role_permissions rp
  WHERE rp.role_id = v_user.role_id
    AND rp.permission_key = p_permission
  LIMIT 1;

  IF NOT COALESCE(v_enabled, false) OR COALESCE(v_scope, 'none') = 'none' THEN
    RETURN false;
  END IF;

  -- Check 'route_assignments' feature toggle (org-level for STU, user override for Regular)
  IF v_user.organization_id IS NOT NULL THEN
    SELECT COALESCE(
      (SELECT orgf.enabled FROM public.organization_features orgf
       WHERE orgf.organization_id = v_user.organization_id
         AND orgf.feature_key = 'route_assignments'),
      (SELECT ff.default_for_org FROM public.feature_flags ff WHERE ff.key = 'route_assignments'),
      true
    ) INTO v_feature_enabled;
  ELSE
    SELECT COALESCE(
      (SELECT ufo.enabled FROM public.user_feature_overrides ufo
       WHERE ufo.user_id = v_user.id
         AND ufo.feature_key = 'route_assignments'),
      (SELECT ff.default_for_regular FROM public.feature_flags ff WHERE ff.key = 'route_assignments'),
      true
    ) INTO v_feature_enabled;
  END IF;

  IF NOT COALESCE(v_feature_enabled, false) THEN
    RETURN false;
  END IF;

  -- Check target bus scope
  SELECT b.organization_id, b.region_id, b.depot_id, b.created_by
  INTO v_bus
  FROM public.buses b
  WHERE b.id = p_bus_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  CASE v_scope
    WHEN 'global' THEN
      RETURN true;
    WHEN 'org' THEN
      RETURN v_bus.organization_id IS NOT NULL
         AND v_user.organization_id::text = v_bus.organization_id::text;
    WHEN 'region' THEN
      RETURN v_bus.organization_id IS NOT NULL
         AND v_bus.region_id IS NOT NULL
         AND v_user.organization_id::text = v_bus.organization_id::text
         AND v_user.region_id::text = v_bus.region_id::text;
    WHEN 'depot' THEN
      RETURN v_bus.organization_id IS NOT NULL
         AND v_bus.depot_id IS NOT NULL
         AND v_user.organization_id::text = v_bus.organization_id::text
         AND v_user.depot_id::text = v_bus.depot_id::text;
    WHEN 'own' THEN
      RETURN v_bus.organization_id IS NULL
         AND v_bus.depot_id IS NULL
         AND v_bus.created_by IS NOT NULL
         AND (v_bus.created_by::text = auth.uid()::text OR v_bus.created_by::text = v_user.id::text);
    ELSE
      RETURN false;
  END CASE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.auth_can_access_route_assignment(UUID, TEXT) TO authenticated;

ALTER TABLE public.bus_route_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Scoped read bus_route_assignments" ON public.bus_route_assignments;
CREATE POLICY "Scoped read bus_route_assignments"
  ON public.bus_route_assignments FOR SELECT TO authenticated
  USING (public.auth_can_access_route_assignment(bus_id, 'route_assignments.view'));

DROP POLICY IF EXISTS "Scoped insert bus_route_assignments" ON public.bus_route_assignments;
CREATE POLICY "Scoped insert bus_route_assignments"
  ON public.bus_route_assignments FOR INSERT TO authenticated
  WITH CHECK (public.auth_can_access_route_assignment(bus_id, 'route_assignments.manage'));

DROP POLICY IF EXISTS "Scoped update bus_route_assignments" ON public.bus_route_assignments;
CREATE POLICY "Scoped update bus_route_assignments"
  ON public.bus_route_assignments FOR UPDATE TO authenticated
  USING (public.auth_can_access_route_assignment(bus_id, 'route_assignments.manage'))
  WITH CHECK (public.auth_can_access_route_assignment(bus_id, 'route_assignments.manage'));

DROP POLICY IF EXISTS "Scoped delete bus_route_assignments" ON public.bus_route_assignments;
CREATE POLICY "Scoped delete bus_route_assignments"
  ON public.bus_route_assignments FOR DELETE TO authenticated
  USING (public.auth_can_access_route_assignment(bus_id, 'route_assignments.manage'));

-- ------------------------------------------------------------------------------
-- 6. Atomic Multi-Bus x Multi-Route Bulk Assignment RPC
--    Modes:
--      - 'add'     : Append selected routes to selected buses (idempotent)
--      - 'replace' : Replace selected buses' routes with exactly p_route_ids (supports empty array to clear)
--      - 'remove'  : Unassign selected routes from selected buses
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bulk_assign_routes_to_buses(
  p_bus_ids UUID[],
  p_route_ids UUID[],
  p_mode TEXT DEFAULT 'add'
)
RETURNS JSONB AS $$
DECLARE
  v_bus_id UUID;
  v_inserted_count INT := 0;
  v_deleted_count INT := 0;
  v_bus_ids UUID[];
  v_route_ids UUID[];
BEGIN
  IF p_mode NOT IN ('add', 'replace', 'remove') THEN
    RAISE EXCEPTION 'Invalid mode "%". Expected one of: add, replace, remove.', p_mode;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT id), '{}') INTO v_bus_ids
  FROM unnest(COALESCE(p_bus_ids, '{}')) AS id;

  SELECT COALESCE(array_agg(DISTINCT id), '{}') INTO v_route_ids
  FROM unnest(COALESCE(p_route_ids, '{}')) AS id;

  IF array_length(v_bus_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'At least one bus must be selected.';
  END IF;

  IF p_mode IN ('add', 'remove') AND array_length(v_route_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'At least one route must be selected for "%" mode.', p_mode;
  END IF;

  -- Verify permission + scope for every target bus upfront
  FOREACH v_bus_id IN ARRAY v_bus_ids LOOP
    IF NOT public.auth_can_access_route_assignment(v_bus_id, 'route_assignments.manage') THEN
      RAISE EXCEPTION 'Access denied for bus (%).', v_bus_id;
    END IF;
  END LOOP;

  IF p_mode = 'remove' THEN
    DELETE FROM public.bus_route_assignments
    WHERE bus_id = ANY(v_bus_ids)
      AND route_id = ANY(v_route_ids);
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  ELSIF p_mode = 'replace' THEN
    DELETE FROM public.bus_route_assignments
    WHERE bus_id = ANY(v_bus_ids)
      AND NOT (route_id = ANY(v_route_ids));
    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

    IF array_length(v_route_ids, 1) IS NOT NULL THEN
      INSERT INTO public.bus_route_assignments (bus_id, route_id, display_order, assigned_by)
      SELECT
        b_id,
        r.route_id,
        (r.ord - 1)::INT,
        auth.uid()
      FROM unnest(v_bus_ids) AS b_id
      CROSS JOIN unnest(v_route_ids) WITH ORDINALITY AS r(route_id, ord)
      ON CONFLICT (bus_id, route_id) DO NOTHING;
      GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
    END IF;

  ELSE -- 'add'
    INSERT INTO public.bus_route_assignments (bus_id, route_id, display_order, assigned_by)
    SELECT
      b_id,
      r.route_id,
      (r.ord - 1)::INT,
      auth.uid()
    FROM unnest(v_bus_ids) AS b_id
    CROSS JOIN unnest(v_route_ids) WITH ORDINALITY AS r(route_id, ord)
    ON CONFLICT (bus_id, route_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'mode', p_mode,
    'buses_affected', COALESCE(array_length(v_bus_ids, 1), 0),
    'routes_targeted', COALESCE(array_length(v_route_ids, 1), 0),
    'inserted', v_inserted_count,
    'deleted', v_deleted_count
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.bulk_assign_routes_to_buses(UUID[], UUID[], TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. Register 'route-assignments' in Maintenance Mode Table
-- ------------------------------------------------------------------------------
INSERT INTO public.app_maintenance (key, scope, label, description, is_enabled)
VALUES
  ('route-assignments', 'page', 'Route Assignments', 'Multi-route to multi-bus fleet assignment workspace and bus-targeted export/Wi-Fi transfer (/home/route-assignments)', false)
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 8. Refresh PostgREST Schema Cache (ensures new table & RPC are immediately visible)
-- ------------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
