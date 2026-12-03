-- ==============================================================================
-- Migration: STU Users Inherit Organization Modules Automatically
-- Goals:
--   1. All STU roles (organization_admin, region_admin, depot_admin) inherit
--      effective_features directly from their organization's org_features.
--      User-level module flags apply only to standalone Regular Customers.
--   2. Backfill existing STU users in public.users to match their organization's
--      PIS, PAS, ITMS, v1_routes, v2_routes columns for legacy consistency.
-- ==============================================================================

-- 1. Sync all existing STU users' module columns with their parent organization
UPDATE public.users u
SET
  "PIS" = COALESCE(o."PIS", true),
  "PAS" = COALESCE(o."PAS", false),
  "ITMS" = COALESCE(o."ITMS", false),
  v1_routes = COALESCE(o.v1_routes, false),
  v2_routes = COALESCE(o.v2_routes, true)
FROM public.organizations o
WHERE u.organization_id = o.id
  AND COALESCE(u.customer_type, 'stu') <> 'regular';

-- 2. Update get_my_access_profile() so all STU users inherit org_features directly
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
            WHEN 'wifi_transfer' THEN COALESCE(v_user.org_pis, true)
            WHEN 'tts_studio' THEN COALESCE(v_user.org_pas, false)
            WHEN 'stop_simulator' THEN COALESCE(v_user.org_pas, false)
            WHEN 'premade_audios' THEN COALESCE(v_user.org_pas, false)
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

  -- Effective features:
  --   super   -> all true
  --   regular -> user-level flags (no parent org)
  --   STU     -> inherited directly from organization's org_features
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
          COALESCE((v_org_features ->> ff.key)::boolean, ff.default_for_org)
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
