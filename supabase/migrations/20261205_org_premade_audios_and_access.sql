-- ============================================================================
-- Migration: Organization & Global Premade Audios + Access Registry, Org Feature
-- Toggles & Maintenance Mode Metadata (Hard Deletes Only)
-- ============================================================================

-- 1. Add organization ownership to public.premade_audios (NULL = Global/Master)
ALTER TABLE public.premade_audios
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_premade_audios_organization_id
  ON public.premade_audios(organization_id);

DO $$
DECLARE
  v_con TEXT;
BEGIN
  FOR v_con IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'premade_audios'
      AND con.contype = 'u'
  LOOP
    EXECUTE format('ALTER TABLE public.premade_audios DROP CONSTRAINT IF EXISTS %I', v_con);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_premade_audios_global_ref_unique
  ON public.premade_audios (lower(trim(reference_text)))
  WHERE organization_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_premade_audios_org_ref_unique
  ON public.premade_audios (organization_id, lower(trim(reference_text)))
  WHERE organization_id IS NOT NULL;

-- 2. Register 'premade_audios' in Organization Feature Toggles & Seed Trigger
INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description)
VALUES (
  'premade_audios',
  'PAS',
  true,
  false,
  'Organization & global premade announcement audio library and route picker'
)
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description;

INSERT INTO public.organization_features (organization_id, feature_key, enabled)
SELECT o.id, 'premade_audios', COALESCE(o."PAS", false)
FROM public.organizations o
ON CONFLICT (organization_id, feature_key) DO NOTHING;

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

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.organization_features (organization_id, feature_key, enabled)
    VALUES
      (NEW.id, 'wifi_transfer', COALESCE(NEW."PIS", false)),
      (NEW.id, 'tts_studio', COALESCE(NEW."PAS", false)),
      (NEW.id, 'stop_simulator', COALESCE(NEW."PAS", false)),
      (NEW.id, 'premade_audios', COALESCE(NEW."PAS", false)),
      (NEW.id, 'font_configuration', false)
    ON CONFLICT (organization_id, feature_key) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Update Access Registry Permissions & Default Role Matrix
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
    'premade_audios.view',
    'audio',
    'View Premade Audios',
    '{"PAS"}',
    'any',
    '{"premade_audios"}',
    'Access global and organization premade audios inventory page'
  ),
  (
    'premade_audios.manage',
    'audio',
    'Manage Premade Audios',
    '{"PAS"}',
    'any',
    '{"premade_audios"}',
    'Create, edit, and delete premade audios within assigned scope'
  )
ON CONFLICT (key) DO UPDATE SET
  category = EXCLUDED.category,
  label = EXCLUDED.label,
  required_modules = EXCLUDED.required_modules,
  module_match_mode = EXCLUDED.module_match_mode,
  required_features = EXCLUDED.required_features,
  description = EXCLUDED.description;

WITH premade_role_matrix(role_slug, perm_key, scope_val) AS (
  VALUES
    ('master', 'premade_audios.view', 'global'),
    ('master', 'premade_audios.manage', 'global'),
    ('organization_admin', 'premade_audios.view', 'org'),
    ('organization_admin', 'premade_audios.manage', 'org')
)
INSERT INTO public.role_permissions (role_id, permission_key, enabled, scope)
SELECT
  r.id,
  ap.key,
  true,
  pm.scope_val
FROM premade_role_matrix pm
JOIN public.roles r
  ON (
    (pm.role_slug = 'master' AND lower(r.name) IN ('master', 'super_admin', 'super admin'))
    OR lower(r.name) = pm.role_slug
  )
JOIN public.access_permissions ap ON ap.key = pm.perm_key
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- 4. Tenant-Isolated RLS for public.premade_audios
CREATE OR REPLACE FUNCTION public.auth_can_access_premade_audio(
  p_org_id UUID,
  p_permission TEXT
)
RETURNS BOOLEAN AS $$
DECLARE
  v_user RECORD;
  v_enabled BOOLEAN;
  v_scope TEXT;
  v_feature_enabled BOOLEAN;
BEGIN
  IF public.auth_is_super_admin() THEN
    RETURN true;
  END IF;

  IF p_org_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT u.organization_id, u.role_id, o."PAS" AS org_pas
  INTO v_user
  FROM public.users u
  JOIN public.organizations o ON o.id = u.organization_id
  WHERE u.user_id = auth.uid()
  LIMIT 1;

  IF NOT FOUND OR v_user.organization_id IS NULL THEN
    RETURN false;
  END IF;

  IF v_user.organization_id <> p_org_id THEN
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
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.auth_can_access_premade_audio(UUID, TEXT) TO authenticated;

ALTER TABLE public.premade_audios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read premade audios" ON public.premade_audios;
DROP POLICY IF EXISTS "Scoped read premade audios" ON public.premade_audios;
CREATE POLICY "Scoped read premade audios"
  ON public.premade_audios FOR SELECT TO authenticated
  USING (
    public.auth_is_super_admin()
    OR organization_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.user_id = auth.uid()
        AND u.organization_id = premade_audios.organization_id
    )
  );

DROP POLICY IF EXISTS "Permission gated insert premade audios" ON public.premade_audios;
CREATE POLICY "Permission gated insert premade audios"
  ON public.premade_audios FOR INSERT TO authenticated
  WITH CHECK (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage'));

DROP POLICY IF EXISTS "Permission gated update premade audios" ON public.premade_audios;
CREATE POLICY "Permission gated update premade audios"
  ON public.premade_audios FOR UPDATE TO authenticated
  USING (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage'))
  WITH CHECK (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage'));

DROP POLICY IF EXISTS "Permission gated delete premade audios" ON public.premade_audios;
CREATE POLICY "Permission gated delete premade audios"
  ON public.premade_audios FOR DELETE TO authenticated
  USING (public.auth_can_access_premade_audio(organization_id, 'premade_audios.manage'));

-- 5. Sync Maintenance Mode Metadata for 'premade-audios' (Preserves is_enabled)
INSERT INTO public.app_maintenance (key, scope, label, description, is_enabled)
VALUES (
  'premade-audios',
  'page',
  'Premade Audios',
  'Global and organization pre-recorded and Edge-TTS audio clips (/home/premade-audios)',
  false
)
ON CONFLICT (key) DO UPDATE SET
  label = EXCLUDED.label,
  description = EXCLUDED.description;
