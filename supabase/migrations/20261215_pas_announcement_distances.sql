-- ==============================================================================
-- Migration: Global PAS Announcement Distance Configuration & Route Storage
-- Additive only — does not alter existing RPCs or unrelated tables.
-- ==============================================================================

-- 1. Add config JSONB column to feature_flags (if not present)
ALTER TABLE public.feature_flags
  ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Register 'pas_announcement_distances' under PAS with default distance buckets
INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description, config)
VALUES (
  'pas_announcement_distances',
  'PAS',
  true,
  true,
  'Global distance-based trigger thresholds (in meters) for current, next, and arriving stop PAS announcements',
  '{
    "version": 1,
    "unit": "meters",
    "buckets": [
      { "id": "lte_500m", "label": "<= 500 m", "min_distance_m": 0, "max_distance_m": 500, "current_m": 0, "next_m": 100, "arriving_m": 150 },
      { "id": "501m_to_1km", "label": "501 m - 1 km", "min_distance_m": 501, "max_distance_m": 1000, "current_m": 0, "next_m": 200, "arriving_m": 300 },
      { "id": "1km_to_2km", "label": "1 km - 2 km", "min_distance_m": 1001, "max_distance_m": 2000, "current_m": 0, "next_m": 300, "arriving_m": 500 },
      { "id": "2km_to_5km", "label": "2 km - 5 km", "min_distance_m": 2001, "max_distance_m": 5000, "current_m": 0, "next_m": 500, "arriving_m": 750 },
      { "id": "5km_to_10km", "label": "5 km - 10 km", "min_distance_m": 5001, "max_distance_m": 10000, "current_m": 0, "next_m": 750, "arriving_m": 1000 },
      { "id": "gt_10km", "label": "> 10 km", "min_distance_m": 10001, "max_distance_m": null, "current_m": 0, "next_m": 1000, "arriving_m": 1500 }
    ]
  }'::jsonb
)
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description,
  config = CASE
    WHEN public.feature_flags.config IS NULL OR public.feature_flags.config = '{}'::jsonb
      THEN EXCLUDED.config
    ELSE public.feature_flags.config
  END;

-- 3. Backfill feature toggle for existing organizations & regular customers
INSERT INTO public.organization_features (organization_id, feature_key, enabled)
SELECT o.id, 'pas_announcement_distances', COALESCE(o."PAS", false)
FROM public.organizations o
ON CONFLICT (organization_id, feature_key) DO NOTHING;

INSERT INTO public.user_feature_overrides (user_id, feature_key, enabled)
SELECT u.id, 'pas_announcement_distances', COALESCE(u."PAS", false)
FROM public.users u
LEFT JOIN public.roles r ON r.id = u.role_id
WHERE u.customer_type = 'regular'
   OR lower(COALESCE(r.name, '')) = 'user'
   OR (u.organization_id IS NULL AND lower(COALESCE(r.name, '')) NOT IN ('master', 'super_admin', 'super admin'))
ON CONFLICT (user_id, feature_key) DO NOTHING;

-- 4. Add announcement_distances JSONB column to routes for V2 route config
ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS announcement_distances JSONB;

-- 5. New permission-gated RPC for Master / roles.manage to update global distance rules
CREATE OR REPLACE FUNCTION public.update_pas_announcement_distances(
  p_config JSONB
)
RETURNS JSONB AS $$
BEGIN
  IF NOT public.auth_has_permission('roles.manage') THEN
    RAISE EXCEPTION 'Permission denied: roles.manage permission required';
  END IF;

  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object' OR jsonb_typeof(p_config -> 'buckets') <> 'array' THEN
    RAISE EXCEPTION 'Invalid PAS announcement distance configuration payload';
  END IF;

  UPDATE public.feature_flags
  SET config = p_config
  WHERE key = 'pas_announcement_distances';

  RETURN p_config;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.update_pas_announcement_distances(JSONB) TO authenticated;
