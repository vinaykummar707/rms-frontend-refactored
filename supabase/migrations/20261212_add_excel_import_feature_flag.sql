-- ==============================================================================
-- Migration: Register 'excel_import' feature toggle for Organizations & Regular Customers
-- ==============================================================================

INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description)
VALUES (
  'excel_import',
  NULL,
  false,
  false,
  'Bulk import Regions, Depots, Stops, and Buses from Excel spreadsheets'
)
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description;

INSERT INTO public.organization_features (organization_id, feature_key, enabled)
SELECT o.id, 'excel_import', false
FROM public.organizations o
ON CONFLICT (organization_id, feature_key) DO NOTHING;

INSERT INTO public.user_feature_overrides (user_id, feature_key, enabled)
SELECT u.id, 'excel_import', false
FROM public.users u
LEFT JOIN public.roles r ON r.id = u.role_id
WHERE u.customer_type = 'regular'
   OR lower(COALESCE(r.name, '')) = 'user'
   OR (u.organization_id IS NULL AND lower(COALESCE(r.name, '')) NOT IN ('master', 'super_admin', 'super admin'))
ON CONFLICT (user_id, feature_key) DO NOTHING;
