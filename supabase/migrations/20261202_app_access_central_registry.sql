-- ==============================================================================
-- Migration: App Access Central Registry, Role Permissions & Org Feature Toggles
-- Target: Supabase PostgreSQL Database
-- Goals:
--   1. Remove 'guest' and 'area_admin' roles (migrate area_admin -> region_admin; hard-delete unreferenced)
--   2. Restrict User Management permissions strictly to master, organization_admin, region_admin
--   3. Create access_permissions & role_permissions tables for DB-managed role rights
--   4. Create feature_flags, organization_features & user_feature_overrides tables
--   5. Provide get_my_access_profile() RPC & tighten RLS on audio/access tables
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Roles Metadata Standardization & Role Cleanup
-- ------------------------------------------------------------------------------
ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_tier TEXT DEFAULT 'stu',
  ADD COLUMN IF NOT EXISTS default_route TEXT DEFAULT '/home/dashboard',
  ADD COLUMN IF NOT EXISTS hierarchy_rank INT DEFAULT 50,
  ADD COLUMN IF NOT EXISTS is_system BOOLEAN DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'roles_customer_tier_check'
  ) THEN
    ALTER TABLE public.roles
      ADD CONSTRAINT roles_customer_tier_check
      CHECK (customer_tier IN ('super', 'stu', 'regular'));
  END IF;
END $$;

-- Migrate any existing area_admin users to region_admin before deactivating area_admin
DO $$
DECLARE
  v_region_role_id UUID;
  v_area_role_id UUID;
BEGIN
  SELECT id INTO v_region_role_id
  FROM public.roles
  WHERE lower(name) = 'region_admin'
  LIMIT 1;

  SELECT id INTO v_area_role_id
  FROM public.roles
  WHERE lower(name) = 'area_admin'
  LIMIT 1;

  IF v_region_role_id IS NOT NULL AND v_area_role_id IS NOT NULL THEN
    UPDATE public.users
    SET role_id = v_region_role_id
    WHERE role_id = v_area_role_id;
  END IF;
END $$;

-- Hard-delete unreferenced removed roles ('guest', 'area_admin')
DELETE FROM public.roles r
WHERE lower(r.name) IN ('guest', 'area_admin')
  AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.role_id = r.id);

-- Ensure canonical metadata on active system roles
UPDATE public.roles
SET display_name = 'Super Admin',
    customer_tier = 'super',
    default_route = '/home/dashboard',
    hierarchy_rank = 100,
    is_system = true
WHERE lower(name) IN ('master', 'super_admin', 'super admin');

UPDATE public.roles
SET display_name = 'Organization Admin',
    customer_tier = 'stu',
    default_route = '/home/dashboard',
    hierarchy_rank = 80,
    is_system = true
WHERE lower(name) = 'organization_admin';

UPDATE public.roles
SET display_name = 'Region Admin',
    customer_tier = 'stu',
    default_route = '/home/dashboard',
    hierarchy_rank = 60,
    is_system = true
WHERE lower(name) = 'region_admin';

UPDATE public.roles
SET display_name = 'Depot Admin',
    customer_tier = 'stu',
    default_route = '/home/routes',
    hierarchy_rank = 40,
    is_system = true
WHERE lower(name) = 'depot_admin';

UPDATE public.roles
SET display_name = 'Regular Customer',
    customer_tier = 'regular',
    default_route = '/home/regular-routes',
    hierarchy_rank = 20,
    is_system = true
WHERE lower(name) = 'user';

-- ------------------------------------------------------------------------------
-- 2. Central Permission Catalog & Role Access Matrix Tables
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.access_permissions (
  key TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  required_modules TEXT[] NOT NULL DEFAULT '{}',
  module_match_mode TEXT NOT NULL DEFAULT 'any' CHECK (module_match_mode IN ('any', 'all')),
  required_features TEXT[] NOT NULL DEFAULT '{}',
  description TEXT
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES public.access_permissions(key) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  scope TEXT NOT NULL DEFAULT 'org' CHECK (scope IN ('global', 'org', 'region', 'depot', 'own', 'none')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (role_id, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON public.role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_key ON public.role_permissions(permission_key);

-- Seed canonical permissions matching src/core/access/registry.ts
INSERT INTO public.access_permissions (key, category, label, required_modules, module_match_mode, required_features, description)
VALUES
  -- Overview / Tenant Management
  ('dashboard.view', 'overview', 'View Dashboard', '{}', 'any', '{}', 'Access analytics and overview dashboard'),
  ('organizations.view', 'organization', 'View Organizations', '{}', 'any', '{}', 'View STU organizations list'),
  ('organizations.manage', 'organization', 'Manage Organizations', '{}', 'any', '{}', 'Create, edit, suspend, and delete organizations'),
  ('organizations.switch', 'organization', 'Switch Active Organization', '{}', 'any', '{}', 'Use global tenant switcher across organizations'),
  ('regular_customers.view', 'regular_customer', 'View Regular Customers', '{}', 'any', '{}', 'View standalone regular customer accounts'),
  ('regular_customers.manage', 'regular_customer', 'Manage Regular Customers', '{}', 'any', '{}', 'Create, edit, suspend, and delete regular customer accounts'),

  -- Regions & Depots
  ('regions.view', 'region', 'View Regions', '{"PIS","PAS","ITMS"}', 'any', '{}', 'View administrative regions'),
  ('regions.manage', 'region', 'Manage Regions', '{"PIS","PAS","ITMS"}', 'any', '{}', 'Create, edit, and delete regions'),
  ('depots.view', 'depot', 'View Depots', '{"PIS","PAS","ITMS"}', 'any', '{}', 'View bus depots'),
  ('depots.manage', 'depot', 'Manage Depots', '{"PIS","PAS","ITMS"}', 'any', '{}', 'Create, edit, and delete depots'),

  -- STU User Management (strictly master, organization_admin, region_admin)
  ('users.view', 'user', 'View STU Users', '{}', 'any', '{}', 'View staff user accounts within tenant/region scope'),
  ('users.manage', 'user', 'Manage STU Users', '{}', 'any', '{}', 'Create, edit, suspend, and delete permitted staff accounts'),

  -- Stops & Audio Assets
  ('stops.view', 'stop', 'View Bus Stops', '{"PAS","ITMS"}', 'any', '{}', 'View bus stops directory'),
  ('stops.manage', 'stop', 'Manage Bus Stops', '{"PAS","ITMS"}', 'any', '{}', 'Create, edit, and delete bus stops'),
  ('stops.audio', 'stop', 'Manage Stop Audio', '{"PAS"}', 'any', '{"tts_studio"}', 'Upload or TTS-generate stop announcements'),
  ('premade_audios.view', 'audio', 'View Premade Audios', '{"PAS"}', 'any', '{}', 'Access global premade audios inventory page'),
  ('premade_audios.manage', 'audio', 'Manage Premade Audios', '{"PAS"}', 'any', '{}', 'Create, edit, and delete global premade audios'),
  ('stage_audios.view', 'audio', 'View Stage Audios', '{"PAS"}', 'any', '{}', 'Access global stage audios matrix page'),
  ('stage_audios.manage', 'audio', 'Manage Stage Audios', '{"PAS"}', 'any', '{}', 'Create, edit, and delete global stage audio clips'),

  -- Routes & Route Creation Editors
  ('routes.view', 'route', 'View STU Routes', '{"PIS","PAS","ITMS"}', 'any', '{}', 'View depot-scoped routes table'),
  ('routes.manage', 'route', 'Manage STU Routes', '{"PIS","PAS","ITMS"}', 'any', '{}', 'Create, edit, duplicate, return-clone, and delete depot routes'),
  ('routes.v1', 'route', 'Use V1 Route Engine', '{"PIS"}', 'any', '{"v1_routes"}', 'Create, edit, and export V1 routes'),
  ('routes.v2', 'route', 'Use V2 Route Engine', '{"PIS"}', 'any', '{"v2_routes"}', 'Create, edit, and export V2 routes'),
  ('routes.wifi_transfer', 'route', 'Wi-Fi Board Transfer', '{"PIS"}', 'any', '{"wifi_transfer"}', 'Transfer route configs over Wi-Fi to signboard controllers'),
  ('regular_routes.view', 'route', 'View Regular Routes', '{"PIS","PAS","ITMS"}', 'any', '{}', 'View standalone customer routes'),
  ('regular_routes.manage', 'route', 'Manage Regular Routes', '{"PIS","PAS","ITMS"}', 'any', '{}', 'Create, edit, duplicate, and delete standalone customer routes'),
  ('route_configuration.view', 'route', 'View Route Configuration', '{"PAS","ITMS"}', 'any', '{}', 'Access route simulator / PAS configuration view'),

  -- System & Registry Administration
  ('roles.view', 'system', 'View Roles & Access Matrix', '{}', 'any', '{}', 'View system roles and access permissions matrix'),
  ('roles.manage', 'system', 'Manage Roles & Access Matrix', '{}', 'any', '{}', 'Modify role permissions, scopes, and organization toggles'),
  ('fonts.manage', 'system', 'Manage Fonts', '{}', 'any', '{"font_configuration"}', 'Manage global display font configurations'),
  ('settings.view', 'system', 'View Settings', '{}', 'any', '{}', 'View user/system settings'),
  ('utility.view', 'system', 'View System Utility', '{}', 'any', '{}', 'Access super admin utility tools')
ON CONFLICT (key) DO UPDATE SET
  category = EXCLUDED.category,
  label = EXCLUDED.label,
  required_modules = EXCLUDED.required_modules,
  module_match_mode = EXCLUDED.module_match_mode,
  required_features = EXCLUDED.required_features,
  description = EXCLUDED.description;

-- Seed default Role Permissions cleanly
WITH role_matrix(role_slug, perm_key, scope_val) AS (
  VALUES
    -- Super Admin ('master' / 'super_admin')
    ('master', 'dashboard.view', 'global'),
    ('master', 'organizations.view', 'global'),
    ('master', 'organizations.manage', 'global'),
    ('master', 'organizations.switch', 'global'),
    ('master', 'regular_customers.view', 'global'),
    ('master', 'regular_customers.manage', 'global'),
    ('master', 'regions.view', 'global'),
    ('master', 'regions.manage', 'global'),
    ('master', 'depots.view', 'global'),
    ('master', 'depots.manage', 'global'),
    ('master', 'users.view', 'global'),
    ('master', 'users.manage', 'global'),
    ('master', 'stops.view', 'global'),
    ('master', 'stops.manage', 'global'),
    ('master', 'stops.audio', 'global'),
    ('master', 'premade_audios.view', 'global'),
    ('master', 'premade_audios.manage', 'global'),
    ('master', 'stage_audios.view', 'global'),
    ('master', 'stage_audios.manage', 'global'),
    ('master', 'routes.view', 'global'),
    ('master', 'routes.manage', 'global'),
    ('master', 'routes.v1', 'global'),
    ('master', 'routes.v2', 'global'),
    ('master', 'routes.wifi_transfer', 'global'),
    ('master', 'regular_routes.view', 'global'),
    ('master', 'regular_routes.manage', 'global'),
    ('master', 'route_configuration.view', 'global'),
    ('master', 'roles.view', 'global'),
    ('master', 'roles.manage', 'global'),
    ('master', 'fonts.manage', 'global'),
    ('master', 'settings.view', 'global'),
    ('master', 'utility.view', 'global'),

    -- Organization Admin
    ('organization_admin', 'dashboard.view', 'org'),
    ('organization_admin', 'regions.view', 'org'),
    ('organization_admin', 'regions.manage', 'org'),
    ('organization_admin', 'depots.view', 'org'),
    ('organization_admin', 'depots.manage', 'org'),
    ('organization_admin', 'users.view', 'org'),
    ('organization_admin', 'users.manage', 'org'),
    ('organization_admin', 'stops.view', 'org'),
    ('organization_admin', 'stops.manage', 'org'),
    ('organization_admin', 'stops.audio', 'org'),
    ('organization_admin', 'routes.view', 'org'),
    ('organization_admin', 'routes.manage', 'org'),
    ('organization_admin', 'routes.v1', 'org'),
    ('organization_admin', 'routes.v2', 'org'),
    ('organization_admin', 'routes.wifi_transfer', 'org'),
    ('organization_admin', 'route_configuration.view', 'org'),
    ('organization_admin', 'settings.view', 'own'),

    -- Region Admin
    ('region_admin', 'dashboard.view', 'region'),
    ('region_admin', 'regions.view', 'region'),
    ('region_admin', 'depots.view', 'region'),
    ('region_admin', 'depots.manage', 'region'),
    ('region_admin', 'users.view', 'region'),
    ('region_admin', 'users.manage', 'region'),
    ('region_admin', 'stops.view', 'region'),
    ('region_admin', 'stops.manage', 'region'),
    ('region_admin', 'stops.audio', 'region'),
    ('region_admin', 'routes.view', 'region'),
    ('region_admin', 'routes.manage', 'region'),
    ('region_admin', 'routes.v1', 'region'),
    ('region_admin', 'routes.v2', 'region'),
    ('region_admin', 'routes.wifi_transfer', 'region'),
    ('region_admin', 'route_configuration.view', 'region'),
    ('region_admin', 'settings.view', 'own'),

    -- Depot Admin (NO User Management per policy)
    ('depot_admin', 'stops.view', 'depot'),
    ('depot_admin', 'stops.manage', 'depot'),
    ('depot_admin', 'stops.audio', 'depot'),
    ('depot_admin', 'routes.view', 'depot'),
    ('depot_admin', 'routes.manage', 'depot'),
    ('depot_admin', 'routes.v1', 'depot'),
    ('depot_admin', 'routes.v2', 'depot'),
    ('depot_admin', 'routes.wifi_transfer', 'depot'),
    ('depot_admin', 'route_configuration.view', 'depot'),
    ('depot_admin', 'settings.view', 'own'),

    -- Regular Customer ('user')
    ('user', 'regular_routes.view', 'own'),
    ('user', 'regular_routes.manage', 'own'),
    ('user', 'routes.v1', 'own'),
    ('user', 'routes.v2', 'own'),
    ('user', 'routes.wifi_transfer', 'own'),
    ('user', 'settings.view', 'own')
)
INSERT INTO public.role_permissions (role_id, permission_key, enabled, scope)
SELECT
  r.id,
  ap.key,
  CASE WHEN rm.perm_key IS NOT NULL THEN true ELSE false END AS enabled,
  COALESCE(rm.scope_val, 'none') AS scope
FROM public.roles r
CROSS JOIN public.access_permissions ap
LEFT JOIN role_matrix rm
  ON (
    (rm.role_slug = 'master' AND lower(r.name) IN ('master', 'super_admin', 'super admin'))
    OR lower(r.name) = rm.role_slug
  )
  AND rm.perm_key = ap.key
WHERE lower(r.name) NOT IN ('guest', 'area_admin')
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. Feature Flags & Per-Organization Toggles
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.feature_flags (
  key TEXT PRIMARY KEY,
  parent_module TEXT NULL,
  default_for_org BOOLEAN NOT NULL DEFAULT false,
  default_for_regular BOOLEAN NOT NULL DEFAULT false,
  description TEXT
);

INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description)
VALUES
  ('PIS', NULL, true, true, 'Passenger Information System display & route management'),
  ('PAS', NULL, false, false, 'Public Address System stop & slogan voice announcements'),
  ('ITMS', NULL, false, false, 'Intelligent Transit Management System telematics'),
  ('v1_routes', 'PIS', false, false, 'Legacy V1 route builder & format export'),
  ('v2_routes', 'PIS', true, true, 'Modern V2 route builder, internal/external boards & JSON export'),
  ('wifi_transfer', 'PIS', true, true, 'Direct Wi-Fi transfer to signboard controllers'),
  ('tts_studio', 'PAS', true, false, 'Edge-TTS synthesized stop and slogan announcement studio'),
  ('stop_simulator', 'PAS', true, false, 'In-bus stop announcement simulator inside Internal Board editor'),
  ('font_configuration', NULL, false, false, 'Custom LED bitmap font configuration tools')
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description;

CREATE TABLE IF NOT EXISTS public.organization_features (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL REFERENCES public.feature_flags(key) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT false,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (organization_id, feature_key)
);

CREATE TABLE IF NOT EXISTS public.user_feature_overrides (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL REFERENCES public.feature_flags(key) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (user_id, feature_key)
);

-- Backfill organization_features from existing organizations rows
INSERT INTO public.organization_features (organization_id, feature_key, enabled)
SELECT o.id, f.key,
  CASE f.key
    WHEN 'PIS' THEN COALESCE(o."PIS", true)
    WHEN 'PAS' THEN COALESCE(o."PAS", false)
    WHEN 'ITMS' THEN COALESCE(o."ITMS", false)
    WHEN 'v1_routes' THEN COALESCE(o.v1_routes, false)
    WHEN 'v2_routes' THEN COALESCE(o.v2_routes, true)
    WHEN 'wifi_transfer' THEN COALESCE(o."PIS", true)
    WHEN 'tts_studio' THEN COALESCE(o."PAS", false)
    WHEN 'stop_simulator' THEN COALESCE(o."PAS", false)
    ELSE f.default_for_org
  END
FROM public.organizations o
CROSS JOIN public.feature_flags f
ON CONFLICT (organization_id, feature_key) DO NOTHING;

-- Keep organization_features automatically synced when organizations columns change
CREATE OR REPLACE FUNCTION public.sync_org_columns_to_features()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.organization_features (organization_id, feature_key, enabled, updated_at)
  VALUES
    (NEW.id, 'PIS', COALESCE(NEW."PIS", false), now()),
    (NEW.id, 'PAS', COALESCE(NEW."PAS", false), now()),
    (NEW.id, 'ITMS', COALESCE(NEW."ITMS", false), now()),
    (NEW.id, 'v1_routes', COALESCE(NEW.v1_routes, false), now()),
    (NEW.id, 'v2_routes', COALESCE(NEW.v2_routes, true), now())
  ON CONFLICT (organization_id, feature_key)
  DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now();

  -- Seed dependent default flags on newly created orgs
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.organization_features (organization_id, feature_key, enabled)
    VALUES
      (NEW.id, 'wifi_transfer', COALESCE(NEW."PIS", false)),
      (NEW.id, 'tts_studio', COALESCE(NEW."PAS", false)),
      (NEW.id, 'stop_simulator', COALESCE(NEW."PAS", false)),
      (NEW.id, 'font_configuration', false)
    ON CONFLICT (organization_id, feature_key) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_sync_org_columns_to_features ON public.organizations;
CREATE TRIGGER trg_sync_org_columns_to_features
  AFTER INSERT OR UPDATE OF "PIS", "PAS", "ITMS", v1_routes, v2_routes ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_org_columns_to_features();

-- ------------------------------------------------------------------------------
-- 4. SQL Authorization Helpers & Single Profile/Access RPC
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_is_super_admin()
RETURNS BOOLEAN AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT lower(r.name) INTO v_role
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.user_id = auth.uid()
  LIMIT 1;

  RETURN v_role IN ('master', 'super_admin', 'super admin');
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.auth_has_permission(p_key TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_allowed BOOLEAN;
BEGIN
  IF public.auth_is_super_admin() THEN
    RETURN true;
  END IF;

  SELECT rp.enabled INTO v_allowed
  FROM public.users u
  JOIN public.role_permissions rp ON rp.role_id = u.role_id
  WHERE u.user_id = auth.uid()
    AND rp.permission_key = p_key
    AND rp.scope <> 'none'
  LIMIT 1;

  RETURN COALESCE(v_allowed, false);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_my_access_profile()
RETURNS JSONB AS $$
DECLARE
  v_user RECORD;
  v_is_super BOOLEAN;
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

  -- Effective features = super -> all true; STU -> org AND (user override ?? true); regular -> user flags
  SELECT COALESCE(
    jsonb_object_agg(
      ff.key,
      CASE
        WHEN v_is_super THEN true
        WHEN v_user.customer_type = 'regular' OR lower(COALESCE(v_user.role_name, '')) = 'user' OR v_user.organization_id IS NULL THEN
          COALESCE(
            ufo.enabled,
            CASE ff.key
              WHEN 'PIS' THEN COALESCE(v_user.user_pis, true)
              WHEN 'PAS' THEN COALESCE(v_user.user_pas, false)
              WHEN 'ITMS' THEN COALESCE(v_user.user_itms, false)
              WHEN 'v1_routes' THEN COALESCE(v_user.user_v1, false)
              WHEN 'v2_routes' THEN COALESCE(v_user.user_v2, true)
              ELSE ff.default_for_regular
            END
          )
        ELSE
          (
            COALESCE((v_org_features ->> ff.key)::boolean, ff.default_for_org)
            AND COALESCE(
              ufo.enabled,
              CASE ff.key
                WHEN 'PIS' THEN COALESCE(v_user.user_pis, true)
                WHEN 'PAS' THEN COALESCE(v_user.user_pas, true)
                WHEN 'ITMS' THEN COALESCE(v_user.user_itms, true)
                WHEN 'v1_routes' THEN COALESCE(v_user.user_v1, true)
                WHEN 'v2_routes' THEN COALESCE(v_user.user_v2, true)
                ELSE true
              END
            )
          )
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
    'customer_tier', COALESCE(v_user.role_tier, CASE WHEN v_is_super THEN 'super' WHEN v_user.customer_type = 'regular' THEN 'regular' ELSE 'stu' END),
    'default_route', COALESCE(v_user.role_default_route, '/home/dashboard'),
    'hierarchy_rank', COALESCE(v_user.role_hierarchy_rank, 50),
    'permissions', v_permissions,
    'org_features', v_org_features,
    'effective_features', v_effective_features
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_my_access_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_has_permission(TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. Row Level Security for Central Access Tables & Hardened Audio Mutations
-- ------------------------------------------------------------------------------
ALTER TABLE public.access_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_feature_overrides ENABLE ROW LEVEL SECURITY;

-- Catalog & feature definitions: authenticated read, Super Admin manage
DROP POLICY IF EXISTS "Authenticated read access_permissions" ON public.access_permissions;
CREATE POLICY "Authenticated read access_permissions"
  ON public.access_permissions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Super admin manage access_permissions" ON public.access_permissions;
CREATE POLICY "Super admin manage access_permissions"
  ON public.access_permissions FOR ALL TO authenticated
  USING (public.auth_is_super_admin())
  WITH CHECK (public.auth_is_super_admin());

DROP POLICY IF EXISTS "Authenticated read feature_flags" ON public.feature_flags;
CREATE POLICY "Authenticated read feature_flags"
  ON public.feature_flags FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Super admin manage feature_flags" ON public.feature_flags;
CREATE POLICY "Super admin manage feature_flags"
  ON public.feature_flags FOR ALL TO authenticated
  USING (public.auth_is_super_admin())
  WITH CHECK (public.auth_is_super_admin());

-- Role permissions: authenticated read, roles.manage for mutations
DROP POLICY IF EXISTS "Authenticated read role_permissions" ON public.role_permissions;
CREATE POLICY "Authenticated read role_permissions"
  ON public.role_permissions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage role_permissions" ON public.role_permissions;
CREATE POLICY "Admins manage role_permissions"
  ON public.role_permissions FOR ALL TO authenticated
  USING (public.auth_has_permission('roles.manage'))
  WITH CHECK (public.auth_has_permission('roles.manage'));

-- Organization features: authenticated read own/all, organizations.manage for writes
DROP POLICY IF EXISTS "Authenticated read organization_features" ON public.organization_features;
CREATE POLICY "Authenticated read organization_features"
  ON public.organization_features FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Org managers manage organization_features" ON public.organization_features;
CREATE POLICY "Org managers manage organization_features"
  ON public.organization_features FOR ALL TO authenticated
  USING (public.auth_has_permission('organizations.manage') OR public.auth_has_permission('roles.manage'))
  WITH CHECK (public.auth_has_permission('organizations.manage') OR public.auth_has_permission('roles.manage'));

-- User feature overrides: authenticated read, users.manage for writes
DROP POLICY IF EXISTS "Authenticated read user_feature_overrides" ON public.user_feature_overrides;
CREATE POLICY "Authenticated read user_feature_overrides"
  ON public.user_feature_overrides FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "User managers manage user_feature_overrides" ON public.user_feature_overrides;
CREATE POLICY "User managers manage user_feature_overrides"
  ON public.user_feature_overrides FOR ALL TO authenticated
  USING (public.auth_has_permission('users.manage'))
  WITH CHECK (public.auth_has_permission('users.manage'));

-- Harden stage_audios & premade_audios write RLS (authenticated read, super/permission write)
DO $$
BEGIN
  IF to_regclass('public.stage_audios') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Authenticated users can insert stage audios" ON public.stage_audios;
    DROP POLICY IF EXISTS "Authenticated users can update stage audios" ON public.stage_audios;
    DROP POLICY IF EXISTS "Authenticated users can delete stage audios" ON public.stage_audios;
    DROP POLICY IF EXISTS "Permission gated insert stage audios" ON public.stage_audios;
    DROP POLICY IF EXISTS "Permission gated update stage audios" ON public.stage_audios;
    DROP POLICY IF EXISTS "Permission gated delete stage audios" ON public.stage_audios;

    CREATE POLICY "Permission gated insert stage audios"
      ON public.stage_audios FOR INSERT TO authenticated
      WITH CHECK (public.auth_has_permission('stage_audios.manage'));

    CREATE POLICY "Permission gated update stage audios"
      ON public.stage_audios FOR UPDATE TO authenticated
      USING (public.auth_has_permission('stage_audios.manage'))
      WITH CHECK (public.auth_has_permission('stage_audios.manage'));

    CREATE POLICY "Permission gated delete stage audios"
      ON public.stage_audios FOR DELETE TO authenticated
      USING (public.auth_has_permission('stage_audios.manage'));
  END IF;

  IF to_regclass('public.premade_audios') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Permission gated manage premade audios" ON public.premade_audios;
    DROP POLICY IF EXISTS "Permission gated insert premade audios" ON public.premade_audios;
    DROP POLICY IF EXISTS "Permission gated update premade audios" ON public.premade_audios;
    DROP POLICY IF EXISTS "Permission gated delete premade audios" ON public.premade_audios;

    CREATE POLICY "Permission gated insert premade audios"
      ON public.premade_audios FOR INSERT TO authenticated
      WITH CHECK (public.auth_has_permission('premade_audios.manage'));

    CREATE POLICY "Permission gated update premade audios"
      ON public.premade_audios FOR UPDATE TO authenticated
      USING (public.auth_has_permission('premade_audios.manage'))
      WITH CHECK (public.auth_has_permission('premade_audios.manage'));

    CREATE POLICY "Permission gated delete premade audios"
      ON public.premade_audios FOR DELETE TO authenticated
      USING (public.auth_has_permission('premade_audios.manage'));
  END IF;
END $$;
