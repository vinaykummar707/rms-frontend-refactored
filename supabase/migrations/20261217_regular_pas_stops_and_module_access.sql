-- ==============================================================================
-- Migration: Regular Customer PAS Stops, Stops Ownership, & Module Access Fixes
-- Goals:
--   1. Allow Regular Customers (standalone users with organization_id/depot_id NULL)
--      to create and manage their own personal stops via public.stops.created_by.
--   2. Enable stops.view, stops.manage, stops.audio, and bus_kiosk.view for
--      Regular Customers ('user') as well as bus_kiosk.view for STU roles
--      ('organization_admin', 'region_admin', 'depot_admin') where missing.
--   3. Allow V2 Route Builder ('routes.v2' / 'v2_routes') under any enabled core
--      module (PIS, PAS, or ITMS), so PAS-only customers can create/edit routes.
--   4. Default PAS sub-features (tts_studio, stop_simulator, premade_audios,
--      bus_kiosk) to true for regular customers when PAS is enabled.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Personal Stops Support on public.stops
-- ------------------------------------------------------------------------------
ALTER TABLE public.stops
  ALTER COLUMN depot_id DROP NOT NULL,
  ALTER COLUMN organization_id DROP NOT NULL,
  ALTER COLUMN up_latitude DROP NOT NULL,
  ALTER COLUMN up_longitude DROP NOT NULL,
  ALTER COLUMN down_latitude DROP NOT NULL,
  ALTER COLUMN down_longitude DROP NOT NULL;

ALTER TABLE public.stops
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_stops_created_by
  ON public.stops(created_by);

-- If RLS is already enabled on public.stops, ensure Regular Customers can manage their own stops
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'stops'
      AND c.relrowsecurity
  ) THEN
    DROP POLICY IF EXISTS "Regular users manage own stops" ON public.stops;
    CREATE POLICY "Regular users manage own stops"
      ON public.stops FOR ALL TO authenticated
      USING (
        depot_id IS NULL
        AND organization_id IS NULL
        AND created_by IN (
          SELECT u.id FROM public.users u WHERE u.user_id = auth.uid()
        )
      )
      WITH CHECK (
        depot_id IS NULL
        AND organization_id IS NULL
        AND created_by IN (
          SELECT u.id FROM public.users u WHERE u.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Central Permission & Feature Catalog Updates
-- ------------------------------------------------------------------------------
UPDATE public.access_permissions
SET required_modules = ARRAY['PIS', 'PAS', 'ITMS'],
    module_match_mode = 'any'
WHERE key = 'routes.v2';

UPDATE public.feature_flags
SET parent_module = NULL
WHERE key = 'v2_routes';

UPDATE public.feature_flags
SET default_for_regular = true
WHERE key IN ('tts_studio', 'stop_simulator', 'premade_audios', 'bus_kiosk');

-- ------------------------------------------------------------------------------
-- 3. Default Role Permissions Matrix Sync (Non-Destructive for Existing Scopes)
-- ------------------------------------------------------------------------------
WITH role_matrix(role_slug, perm_key, scope_val) AS (
  VALUES
    ('user', 'stops.view', 'own'),
    ('user', 'stops.manage', 'own'),
    ('user', 'stops.audio', 'own'),
    ('user', 'bus_kiosk.view', 'own'),
    ('organization_admin', 'bus_kiosk.view', 'org'),
    ('region_admin', 'bus_kiosk.view', 'region'),
    ('depot_admin', 'bus_kiosk.view', 'depot')
)
INSERT INTO public.role_permissions (role_id, permission_key, enabled, scope)
SELECT
  r.id,
  ap.key,
  true,
  rm.scope_val
FROM role_matrix rm
JOIN public.roles r ON lower(r.name) = rm.role_slug
JOIN public.access_permissions ap ON ap.key = rm.perm_key
ON CONFLICT (role_id, permission_key) DO UPDATE SET
  enabled = CASE
    WHEN NOT public.role_permissions.enabled OR public.role_permissions.scope = 'none'
      THEN true
    ELSE public.role_permissions.enabled
  END,
  scope = CASE
    WHEN public.role_permissions.scope = 'none'
      THEN EXCLUDED.scope
    ELSE public.role_permissions.scope
  END,
  updated_at = timezone('utc'::text, now());

-- ------------------------------------------------------------------------------
-- 4. Backfill PAS Sub-Features for Regular Customers with PAS Enabled
-- ------------------------------------------------------------------------------
WITH regular_pas_users AS (
  SELECT u.id
  FROM public.users u
  LEFT JOIN public.roles r ON r.id = u.role_id
  LEFT JOIN public.user_feature_overrides pas_ufo
    ON pas_ufo.user_id = u.id AND pas_ufo.feature_key = 'PAS'
  WHERE (
    u.customer_type = 'regular'
    OR lower(COALESCE(r.name, '')) = 'user'
    OR (u.organization_id IS NULL AND lower(COALESCE(r.name, '')) NOT IN ('master', 'super_admin', 'super admin'))
  )
  AND COALESCE(pas_ufo.enabled, u."PAS", false) = true
)
INSERT INTO public.user_feature_overrides (user_id, feature_key, enabled)
SELECT
  rpu.id,
  fk.key,
  true
FROM regular_pas_users rpu
CROSS JOIN (
  VALUES
    ('tts_studio'),
    ('stop_simulator'),
    ('premade_audios'),
    ('bus_kiosk'),
    ('pas_announcement_distances')
) AS fk(key)
ON CONFLICT (user_id, feature_key) DO UPDATE SET
  enabled = true,
  updated_at = timezone('utc'::text, now());

-- ------------------------------------------------------------------------------
-- 5. Update get_my_access_profile() to Enforce Parent Modules on Regular Tier
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_access_profile()
RETURNS JSONB AS $$
DECLARE
  v_user RECORD;
  v_is_super BOOLEAN;
  v_is_regular BOOLEAN;
  v_reg_pis BOOLEAN;
  v_reg_pas BOOLEAN;
  v_reg_itms BOOLEAN;
  v_permissions JSONB;
  v_org_features JSONB;
  v_effective_features JSONB;
BEGIN
  SELECT
    u.id,
    u.user_id,
    u.email,
    u.customer_type,
    u.organization_id,
    u.region_id,
    u.depot_id,
    u.role_id,
    u."PIS" AS user_pis,
    u."PAS" AS user_pas,
    u."ITMS" AS user_itms,
    u.v1_routes AS user_v1,
    u.v2_routes AS user_v2,
    r.name AS role_name,
    r.display_name AS role_display_name,
    r.customer_tier AS role_tier,
    r.default_route AS role_default_route,
    r.hierarchy_rank AS role_hierarchy_rank,
    o."PIS" AS org_pis,
    o."PAS" AS org_pas,
    o."ITMS" AS org_itms,
    o.v1_routes AS org_v1,
    o.v2_routes AS org_v2
  INTO v_user
  FROM public.users u
  LEFT JOIN public.roles r ON r.id = u.role_id
  LEFT JOIN public.organizations o ON o.id = u.organization_id
  WHERE u.user_id = auth.uid()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_is_super := lower(COALESCE(v_user.role_name, '')) IN ('master', 'super_admin', 'super admin');
  v_is_regular := NOT v_is_super AND (
    v_user.customer_type = 'regular'
    OR lower(COALESCE(v_user.role_name, '')) = 'user'
    OR v_user.organization_id IS NULL
  );

  -- Role permissions map: { permission_key: { enabled, scope } }
  SELECT COALESCE(
    jsonb_object_agg(
      ap.key,
      jsonb_build_object(
        'enabled', CASE WHEN v_is_super THEN true ELSE COALESCE(rp.enabled, false) END,
        'scope', CASE WHEN v_is_super THEN 'global' ELSE COALESCE(rp.scope, 'none') END
      )
    ),
    '{}'::jsonb
  ) INTO v_permissions
  FROM public.access_permissions ap
  LEFT JOIN public.role_permissions rp
    ON rp.permission_key = ap.key
   AND rp.role_id = v_user.role_id;

  -- Org feature flags map
  IF v_user.organization_id IS NOT NULL THEN
    SELECT COALESCE(
      jsonb_object_agg(
        ff.key,
        COALESCE(
          orgf.enabled,
          CASE ff.key
            WHEN 'PIS' THEN COALESCE(v_user.org_pis, true)
            WHEN 'PAS' THEN COALESCE(v_user.org_pas, false)
            WHEN 'ITMS' THEN COALESCE(v_user.org_itms, false)
            WHEN 'v1_routes' THEN COALESCE(v_user.org_v1, false)
            WHEN 'v2_routes' THEN COALESCE(v_user.org_v2, true)
            WHEN 'wifi_transfer' THEN COALESCE(v_user.org_pis, true)
            WHEN 'tts_studio' THEN COALESCE(v_user.org_pas, false)
            WHEN 'stop_simulator' THEN COALESCE(v_user.org_pas, false)
            WHEN 'premade_audios' THEN COALESCE(v_user.org_pas, false)
            WHEN 'bus_kiosk' THEN COALESCE(v_user.org_pas, false)
            WHEN 'pas_announcement_distances' THEN COALESCE(v_user.org_pas, false)
            ELSE ff.default_for_org
          END
        )
      ),
      '{}'::jsonb
    ) INTO v_org_features
    FROM public.feature_flags ff
    LEFT JOIN public.organization_features orgf
      ON orgf.feature_key = ff.key
     AND orgf.organization_id = v_user.organization_id;
  ELSE
    v_org_features := '{}'::jsonb;
  END IF;

  -- Resolve regular customer parent modules once so child features stay bounded
  IF v_is_regular THEN
    SELECT COALESCE(
      (SELECT ufo.enabled FROM public.user_feature_overrides ufo WHERE ufo.user_id = v_user.id AND ufo.feature_key = 'PIS'),
      COALESCE(v_user.user_pis, true)
    ) INTO v_reg_pis;

    SELECT COALESCE(
      (SELECT ufo.enabled FROM public.user_feature_overrides ufo WHERE ufo.user_id = v_user.id AND ufo.feature_key = 'PAS'),
      COALESCE(v_user.user_pas, false)
    ) INTO v_reg_pas;

    SELECT COALESCE(
      (SELECT ufo.enabled FROM public.user_feature_overrides ufo WHERE ufo.user_id = v_user.id AND ufo.feature_key = 'ITMS'),
      COALESCE(v_user.user_itms, false)
    ) INTO v_reg_itms;
  END IF;

  -- Effective features
  SELECT COALESCE(
    jsonb_object_agg(
      ff.key,
      CASE
        WHEN v_is_super THEN true
        WHEN v_is_regular THEN
          CASE
            WHEN ff.parent_module = 'PIS' AND NOT v_reg_pis THEN false
            WHEN ff.parent_module = 'PAS' AND NOT v_reg_pas THEN false
            WHEN ff.parent_module = 'ITMS' AND NOT v_reg_itms THEN false
            ELSE COALESCE(
              ufo.enabled,
              CASE ff.key
                WHEN 'PIS' THEN v_reg_pis
                WHEN 'PAS' THEN v_reg_pas
                WHEN 'ITMS' THEN v_reg_itms
                WHEN 'v1_routes' THEN COALESCE(v_user.user_v1, false)
                WHEN 'v2_routes' THEN COALESCE(v_user.user_v2, true)
                ELSE ff.default_for_regular
              END
            )
          END
        ELSE
          CASE
            WHEN ff.parent_module IS NOT NULL AND NOT COALESCE((v_org_features ->> ff.parent_module)::boolean, false)
              THEN false
            ELSE COALESCE((v_org_features ->> ff.key)::boolean, ff.default_for_org)
          END
      END
    ),
    '{}'::jsonb
  ) INTO v_effective_features
  FROM public.feature_flags ff
  LEFT JOIN public.user_feature_overrides ufo
    ON ufo.feature_key = ff.key
   AND ufo.user_id = v_user.id;

  RETURN jsonb_build_object(
    'user_record_id', v_user.id,
    'role_id', v_user.role_id,
    'role_name', v_user.role_name,
    'role_display_name', v_user.role_display_name,
    'customer_tier', COALESCE(v_user.role_tier, CASE WHEN v_is_super THEN 'super' WHEN v_is_regular THEN 'regular' ELSE 'stu' END),
    'default_route', COALESCE(v_user.role_default_route, '/home/dashboard'),
    'hierarchy_rank', COALESCE(v_user.role_hierarchy_rank, 50),
    'permissions', v_permissions,
    'org_features', v_org_features,
    'effective_features', v_effective_features
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_my_access_profile() TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. Personal Premade Audios Ownership, Unique Index & RLS Support
-- ------------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_premade_audios_global_ref_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_premade_audios_global_ref_unique
  ON public.premade_audios (lower(trim(reference_text)))
  WHERE organization_id IS NULL AND created_by IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_premade_audios_personal_ref_unique
  ON public.premade_audios (created_by, lower(trim(reference_text)))
  WHERE organization_id IS NULL AND created_by IS NOT NULL;

CREATE OR REPLACE FUNCTION public.auth_can_access_premade_audio(
  p_org_id UUID,
  p_permission TEXT,
  p_created_by UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
  v_user RECORD;
  v_enabled BOOLEAN;
  v_scope TEXT;
  v_pas_enabled BOOLEAN;
  v_feature_enabled BOOLEAN;
BEGIN
  IF public.auth_is_super_admin() THEN
    RETURN true;
  END IF;

  SELECT
    u.id,
    u.user_id,
    u.organization_id,
    u.role_id,
    u.customer_type,
    u."PAS" AS user_pas,
    o."PAS" AS org_pas
  INTO v_user
  FROM public.users u
  LEFT JOIN public.organizations o ON o.id = u.organization_id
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

  -- Tenant organization branch
  IF v_user.organization_id IS NOT NULL THEN
    IF p_org_id IS NULL OR v_user.organization_id <> p_org_id THEN
      RETURN false;
    END IF;

    SELECT COALESCE(
      (
        SELECT orgf.enabled
        FROM public.organization_features orgf
        WHERE orgf.organization_id = v_user.organization_id
          AND orgf.feature_key = 'premade_audios'
      ),
      COALESCE(v_user.org_pas, false)
    ) INTO v_feature_enabled;

    RETURN COALESCE(v_user.org_pas, false) AND COALESCE(v_feature_enabled, false);
  END IF;

  -- Standalone regular customer branch: personal audios only (organization_id IS NULL & created_by = own)
  IF p_org_id IS NOT NULL THEN
    RETURN false;
  END IF;

  IF p_created_by IS NULL OR (p_created_by <> auth.uid() AND p_created_by <> v_user.id) THEN
    RETURN false;
  END IF;

  SELECT COALESCE(
    (SELECT ufo.enabled FROM public.user_feature_overrides ufo WHERE ufo.user_id = v_user.id AND ufo.feature_key = 'PAS'),
    COALESCE(v_user.user_pas, false)
  ) INTO v_pas_enabled;

  SELECT COALESCE(
    (SELECT ufo.enabled FROM public.user_feature_overrides ufo WHERE ufo.user_id = v_user.id AND ufo.feature_key = 'premade_audios'),
    true
  ) INTO v_feature_enabled;

  RETURN COALESCE(v_pas_enabled, false) AND COALESCE(v_feature_enabled, false);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.auth_can_access_premade_audio(UUID, TEXT, UUID) TO authenticated;

DROP POLICY IF EXISTS "Scoped read premade audios" ON public.premade_audios;
CREATE POLICY "Scoped read premade audios"
  ON public.premade_audios FOR SELECT TO authenticated
  USING (
    public.auth_is_super_admin()
    OR (organization_id IS NULL AND created_by IS NULL)
    OR created_by = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.user_id = auth.uid()
        AND (
          u.id = premade_audios.created_by
          OR (
            u.organization_id IS NOT NULL
            AND u.organization_id = premade_audios.organization_id
          )
        )
    )
  );

DROP POLICY IF EXISTS "Permission gated insert premade audios" ON public.premade_audios;
CREATE POLICY "Permission gated insert premade audios"
  ON public.premade_audios FOR INSERT TO authenticated
  WITH CHECK (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage', created_by));

DROP POLICY IF EXISTS "Permission gated update premade audios" ON public.premade_audios;
CREATE POLICY "Permission gated update premade audios"
  ON public.premade_audios FOR UPDATE TO authenticated
  USING (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage', created_by))
  WITH CHECK (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage', created_by));

DROP POLICY IF EXISTS "Permission gated delete premade audios" ON public.premade_audios;
CREATE POLICY "Permission gated delete premade audios"
  ON public.premade_audios FOR DELETE TO authenticated
  USING (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage', created_by));
