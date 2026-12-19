-- ==============================================================================
-- Migration: Register 'dashboard' feature toggle for Organizations & Regular Customers
-- Additive only — matches existing Central Access Registry feature-flag pattern.
-- ==============================================================================

-- 1. Register 'dashboard' feature flag
INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description)
VALUES (
  'dashboard',
  NULL,
  true,
  false,
  'Analytics dashboard, live operations & geofence map, and fleet KPI overview'
)
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description;

-- 2. Gate 'dashboard.view' permission behind the 'dashboard' feature flag
UPDATE public.access_permissions
SET required_features = ARRAY['dashboard']::TEXT[]
WHERE key = 'dashboard.view';

-- 3. Backfill per-organization feature rows (enabled by default for existing STU orgs)
INSERT INTO public.organization_features (organization_id, feature_key, enabled)
SELECT o.id, 'dashboard', true
FROM public.organizations o
ON CONFLICT (organization_id, feature_key) DO NOTHING;

-- 4. Backfill per-user feature overrides for existing Regular Customers (opt-in)
INSERT INTO public.user_feature_overrides (user_id, feature_key, enabled)
SELECT u.id, 'dashboard', false
FROM public.users u
LEFT JOIN public.roles r ON r.id = u.role_id
WHERE u.customer_type = 'regular'
   OR lower(COALESCE(r.name, '')) = 'user'
   OR (u.organization_id IS NULL AND lower(COALESCE(r.name, '')) NOT IN ('master', 'super_admin', 'super admin'))
ON CONFLICT (user_id, feature_key) DO NOTHING;
