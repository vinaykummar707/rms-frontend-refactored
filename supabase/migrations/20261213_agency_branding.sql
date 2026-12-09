-- Agency branding is controlled only by a superadmin/master. Organization and
-- standalone customer branding share one record shape with exactly one owner.
CREATE TABLE IF NOT EXISTS public.agency_branding (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  agency_mode_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  display_name TEXT,
  logo_url TEXT,
  primary_color TEXT,
  custom_domain TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agency_branding_exactly_one_owner CHECK (
    (organization_id IS NOT NULL AND user_id IS NULL) OR
    (organization_id IS NULL AND user_id IS NOT NULL)
  ),
  CONSTRAINT agency_branding_primary_color_check CHECK (
    primary_color IS NULL OR primary_color ~ '^#([A-Fa-f0-9]{3}|[A-Fa-f0-9]{6})$'
  ),
  CONSTRAINT agency_branding_logo_url_check CHECK (
    logo_url IS NULL OR logo_url ~* '^https?://'
  ),
  CONSTRAINT agency_branding_domain_check CHECK (
    custom_domain IS NULL OR custom_domain ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS agency_branding_custom_domain_unique
  ON public.agency_branding (lower(custom_domain))
  WHERE custom_domain IS NOT NULL;

ALTER TABLE public.agency_branding ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenant users read own agency branding" ON public.agency_branding;
CREATE POLICY "Tenant users read own agency branding"
  ON public.agency_branding FOR SELECT TO authenticated
  USING (
    public.auth_is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.users AS tenant_user
      WHERE tenant_user.user_id = auth.uid()
        AND (
          (agency_branding.organization_id IS NOT NULL
            AND tenant_user.organization_id = agency_branding.organization_id)
          OR
          (agency_branding.user_id IS NOT NULL
            AND tenant_user.id = agency_branding.user_id
            AND tenant_user.organization_id IS NULL)
        )
    )
  );

DROP POLICY IF EXISTS "Superadmins manage agency branding" ON public.agency_branding;
CREATE POLICY "Superadmins manage agency branding"
  ON public.agency_branding FOR ALL TO authenticated
  USING (public.auth_is_super_admin())
  WITH CHECK (public.auth_is_super_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_branding TO authenticated;

-- Expose only the public brand identity for a configured portal hostname.
-- The function deliberately returns no owner identifiers or account data.
CREATE OR REPLACE FUNCTION public.resolve_agency_branding(p_hostname TEXT)
RETURNS TABLE(display_name TEXT, logo_url TEXT, primary_color TEXT)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    ab.display_name,
    ab.logo_url,
    ab.primary_color
  FROM public.agency_branding AS ab
  WHERE ab.agency_mode_enabled = TRUE
    AND ab.custom_domain IS NOT NULL
    AND lower(ab.custom_domain) = lower(trim(p_hostname))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_agency_branding(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_agency_branding(TEXT) TO anon, authenticated;
