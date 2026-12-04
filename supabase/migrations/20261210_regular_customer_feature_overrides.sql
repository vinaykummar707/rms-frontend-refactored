-- ==============================================================================
-- Migration: Regular Customer Feature Overrides Backfill & Access Registry RLS
-- Goals:
--   1. Backfill public.user_feature_overrides for existing standalone Regular
--      Customers from their legacy public.users module/route columns.
--   2. Allow roles.manage and regular_customers.manage (in addition to users.manage)
--      to manage public.user_feature_overrides from Access Registry.
-- ==============================================================================

-- 1. Backfill user_feature_overrides for existing regular customers
INSERT INTO public.user_feature_overrides (user_id, feature_key, enabled)
SELECT
  u.id,
  f.key,
  CASE f.key
    WHEN 'PIS' THEN COALESCE(u."PIS", true)
    WHEN 'PAS' THEN COALESCE(u."PAS", false)
    WHEN 'ITMS' THEN COALESCE(u."ITMS", false)
    WHEN 'v1_routes' THEN COALESCE(u.v1_routes, false)
    WHEN 'v2_routes' THEN COALESCE(u.v2_routes, true)
    WHEN 'wifi_transfer' THEN COALESCE(u."PIS", true)
    WHEN 'tts_studio' THEN COALESCE(u."PAS", false)
    WHEN 'stop_simulator' THEN COALESCE(u."PAS", false)
    WHEN 'premade_audios' THEN COALESCE(u."PAS", false)
    ELSE f.default_for_regular
  END
FROM public.users u
LEFT JOIN public.roles r ON r.id = u.role_id
CROSS JOIN public.feature_flags f
WHERE u.customer_type = 'regular'
   OR lower(COALESCE(r.name, '')) = 'user'
   OR (u.organization_id IS NULL AND lower(COALESCE(r.name, '')) NOT IN ('master', 'super_admin', 'super admin'))
ON CONFLICT (user_id, feature_key) DO NOTHING;

-- 2. Allow Access Registry (roles.manage) & regular_customers.manage to manage user_feature_overrides
DROP POLICY IF EXISTS "User managers manage user_feature_overrides" ON public.user_feature_overrides;
CREATE POLICY "User managers manage user_feature_overrides"
  ON public.user_feature_overrides FOR ALL TO authenticated
  USING (
    public.auth_has_permission('users.manage')
    OR public.auth_has_permission('regular_customers.manage')
    OR public.auth_has_permission('roles.manage')
  )
  WITH CHECK (
    public.auth_has_permission('users.manage')
    OR public.auth_has_permission('regular_customers.manage')
    OR public.auth_has_permission('roles.manage')
  );
