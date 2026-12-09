-- ==============================================================================
-- Migration: App-Wide & Per-Page Maintenance Mode Registry
-- Target: Supabase PostgreSQL Database
-- Requirements:
--   1. Entire-app maintenance switch ('__global__')
--   2. Independent per-page maintenance switch for every app route + route-editor
--   3. Super Admin / Master (role master / super_admin) always bypasses & manages toggles
--   4. Unauthenticated login page can read ONLY '__global__' status; authenticated users read all
--   5. Live Realtime updates pushed via supabase_realtime publication
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.app_maintenance (
  key TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('global', 'page')),
  label TEXT NOT NULL,
  description TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  title TEXT,
  message TEXT,
  estimated_end_at TIMESTAMPTZ,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_app_maintenance_scope
  ON public.app_maintenance(scope);

-- Auto-touch updated_at & updated_by when updated
CREATE OR REPLACE FUNCTION public.touch_app_maintenance_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := timezone('utc'::text, now());
  IF auth.uid() IS NOT NULL THEN
    NEW.updated_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_app_maintenance_updated_at ON public.app_maintenance;
CREATE TRIGGER trg_app_maintenance_updated_at
  BEFORE UPDATE ON public.app_maintenance
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_app_maintenance_updated_at();

-- Seed global + all 18 independent page targets cleanly (disabled by default)
INSERT INTO public.app_maintenance (key, scope, label, description, is_enabled)
VALUES
  ('__global__', 'global', 'Entire Application', 'Platform-wide maintenance lock across all non-master portals and editors', false),
  ('dashboard', 'page', 'Dashboard', 'Global or tenant analytics & live telemetry overview (/home/dashboard)', false),
  ('organizations', 'page', 'Organizations', 'Tenant organizations and module management (/home/organizations)', false),
  ('regular-customers', 'page', 'Regular Customers', 'Standalone customer accounts & format permissions (/home/regular-customers)', false),
  ('regular-routes', 'page', 'Regular Routes', 'Standalone customer routes directory (/home/regular-routes)', false),
  ('regions', 'page', 'Regions', 'Administrative operating regions (/home/regions)', false),
  ('depots', 'page', 'Depots', 'Terminal depot facilities (/home/depots)', false),
  ('buses', 'page', 'Bus Registry', 'Bus fleet registry, Wi-Fi & camera IPs (/home/buses)', false),
  ('routes', 'page', 'Routes', 'STU transit routes table & fleet exports (/home/routes)', false),
  ('route-configuration', 'page', 'Route Configuration', 'Route stops & PAS announcements workspace (/home/route-configuration)', false),
  ('stops', 'page', 'Stops', 'Bus stop directory & voice announcements (/home/stops)', false),
  ('bus-kiosk', 'page', 'Bus Kiosk', 'Interactive in-bus passenger kiosk simulator (/home/bus-kiosk)', false),
  ('premade-audios', 'page', 'Premade Audios', 'Global pre-recorded and Edge-TTS audio clips (/home/premade-audios)', false),
  ('stage-audios', 'page', 'Stage Audios', 'Multi-language waypoint stage announcement clips (/home/stage-audios)', false),
  ('users', 'page', 'Users', 'Staff account management and role assignments (/home/users)', false),
  ('roles', 'page', 'Access Registry', 'Central role matrix & feature toggles (/home/roles)', false),
  ('fonts', 'page', 'Font Configuration', 'System LED font glyphs & presets (/home/fonts)', false),
  ('settings', 'page', 'Settings', 'Global application & account settings (/home/settings)', false),
  ('utility', 'page', 'Utility', 'System utilities, data repair & diagnostics (/home/utility)', false),
  ('route-editor', 'page', 'Route Builder / Studio', 'Standalone V1 & V2 LED signboard route editor (/routes/create*)', false)
ON CONFLICT (key) DO NOTHING;

-- Row Level Security
ALTER TABLE public.app_maintenance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anon read global maintenance status" ON public.app_maintenance;
CREATE POLICY "Anon read global maintenance status"
  ON public.app_maintenance FOR SELECT TO anon
  USING (key = '__global__');

DROP POLICY IF EXISTS "Authenticated read all maintenance settings" ON public.app_maintenance;
CREATE POLICY "Authenticated read all maintenance settings"
  ON public.app_maintenance FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Super admin manage maintenance settings" ON public.app_maintenance;
CREATE POLICY "Super admin manage maintenance settings"
  ON public.app_maintenance FOR ALL TO authenticated
  USING (public.auth_is_super_admin())
  WITH CHECK (public.auth_is_super_admin());

-- Ensure Realtime streams postgres_changes for instant UI enforcement
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.app_maintenance;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
