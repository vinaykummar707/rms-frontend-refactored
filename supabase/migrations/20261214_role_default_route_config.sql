-- ==============================================================================
-- Migration: Configurable Role Default Landing Route (Access Registry)
-- Target: Supabase PostgreSQL Database
-- Goals:
--   1. Ensure public.roles.default_route exists
--   2. Provide permission-gated RPC update_role_default_route(p_role_id, p_default_route)
--      so Super Admins / roles.manage holders can configure per-role landing pages
-- ==============================================================================

ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS default_route TEXT DEFAULT '/home/dashboard';

CREATE OR REPLACE FUNCTION public.update_role_default_route(
  p_role_id UUID,
  p_default_route TEXT
)
RETURNS TEXT AS $$
DECLARE
  v_clean_route TEXT;
BEGIN
  IF NOT public.auth_has_permission('roles.manage') THEN
    RAISE EXCEPTION 'Permission denied: roles.manage permission required';
  END IF;

  v_clean_route := trim(COALESCE(p_default_route, ''));

  IF v_clean_route = '' OR v_clean_route !~ '^/home/[a-z0-9-]+$' THEN
    RAISE EXCEPTION 'Invalid default route: %', p_default_route;
  END IF;

  UPDATE public.roles
  SET default_route = v_clean_route
  WHERE id = p_role_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role not found: %', p_role_id;
  END IF;

  RETURN v_clean_route;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.update_role_default_route(UUID, TEXT) TO authenticated;
