-- ==============================================================================
-- Migration: Register 'wifi_ota_update' Feature Flag, Access Registry Permissions,
--            and 'wifi-device' Maintenance Mode Target
-- Target: Supabase PostgreSQL Database
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Feature Flag: 'wifi_ota_update' (Organizations & Regular Customers)
-- ------------------------------------------------------------------------------
INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description)
VALUES (
  'wifi_ota_update',
  NULL,
  true,
  true,
  'PAS STM32 firmware flashing, ESP Wi-Fi OTA updates, bootloader tools, SD route inspection, and AP settings'
)
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description;

-- Backfill per-organization feature rows
INSERT INTO public.organization_features (organization_id, feature_key, enabled)
SELECT o.id, 'wifi_ota_update', true
FROM public.organizations o
ON CONFLICT (organization_id, feature_key) DO NOTHING;

-- Backfill per-user feature overrides for existing Regular Customers
INSERT INTO public.user_feature_overrides (user_id, feature_key, enabled)
SELECT u.id, 'wifi_ota_update', true
FROM public.users u
LEFT JOIN public.roles r ON r.id = u.role_id
WHERE u.customer_type = 'regular'
   OR lower(COALESCE(r.name, '')) = 'user'
   OR (u.organization_id IS NULL AND lower(COALESCE(r.name, '')) NOT IN ('master', 'super_admin', 'super admin'))
ON CONFLICT (user_id, feature_key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. Access Registry Permissions & Role Matrix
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
    'wifi_device.view',
    'bus',
    'View Wi-Fi Device & OTA',
    '{"PIS","PAS"}',
    'any',
    '{"wifi_ota_update"}',
    'Inspect PAS Wi-Fi device status, staged firmware images, AP settings, and SD routes'
  ),
  (
    'wifi_device.manage',
    'bus',
    'Manage Wi-Fi OTA & AP Settings',
    '{"PIS","PAS"}',
    'any',
    '{"wifi_ota_update"}',
    'Flash STM32 PAS firmware, run ESP OTA updates, probe/reset bootloader, and edit Wi-Fi AP settings'
  )
ON CONFLICT (key) DO UPDATE SET
  category = EXCLUDED.category,
  label = EXCLUDED.label,
  required_modules = EXCLUDED.required_modules,
  module_match_mode = EXCLUDED.module_match_mode,
  required_features = EXCLUDED.required_features,
  description = EXCLUDED.description;

WITH wifi_device_role_matrix(role_slug, perm_key, scope_val) AS (
  VALUES
    ('master', 'wifi_device.view', 'global'),
    ('master', 'wifi_device.manage', 'global'),
    ('organization_admin', 'wifi_device.view', 'org'),
    ('organization_admin', 'wifi_device.manage', 'org'),
    ('region_admin', 'wifi_device.view', 'region'),
    ('region_admin', 'wifi_device.manage', 'region'),
    ('depot_admin', 'wifi_device.view', 'depot'),
    ('depot_admin', 'wifi_device.manage', 'depot'),
    ('user', 'wifi_device.view', 'own'),
    ('user', 'wifi_device.manage', 'own')
)
INSERT INTO public.role_permissions (role_id, permission_key, enabled, scope)
SELECT
  r.id,
  ap.key,
  true,
  wm.scope_val
FROM wifi_device_role_matrix wm
JOIN public.roles r
  ON (
    (wm.role_slug = 'master' AND lower(r.name) IN ('master', 'super_admin', 'super admin'))
    OR lower(r.name) = wm.role_slug
  )
JOIN public.access_permissions ap ON ap.key = wm.perm_key
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. Maintenance Mode Registration ('wifi-device')
-- ------------------------------------------------------------------------------
INSERT INTO public.app_maintenance (key, scope, label, description, is_enabled)
VALUES
  ('wifi-device', 'page', 'Wi-Fi Device & OTA', 'STM32 PAS firmware flashing, ESP Wi-Fi OTA updates, SD route inspection, and AP settings (/home/wifi-device)', false)
ON CONFLICT (key) DO NOTHING;

NOTIFY pgrst, 'reload schema';
