-- ==============================================================================
-- Migration: Bus Kiosk Simulation Feature, Permissions, Storage & Playlist Table
-- ==============================================================================

INSERT INTO public.feature_flags (key, parent_module, default_for_org, default_for_regular, description)
VALUES (
  'bus_kiosk',
  'PAS',
  true,
  false,
  'Interactive in-bus passenger kiosk simulator with live map, PAS audio, and MP4 video ads'
)
ON CONFLICT (key) DO UPDATE SET
  parent_module = EXCLUDED.parent_module,
  default_for_org = EXCLUDED.default_for_org,
  default_for_regular = EXCLUDED.default_for_regular,
  description = EXCLUDED.description;

INSERT INTO public.app_maintenance (key, scope, label, description, is_enabled)
VALUES (
  'bus-kiosk',
  'page',
  'Bus Kiosk',
  'Interactive in-bus passenger kiosk simulator (/home/bus-kiosk)',
  false
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.access_permissions (key, category, label, required_modules, module_match_mode, required_features, description)
VALUES (
  'bus_kiosk.view',
  'route',
  'Bus Kiosk Simulation',
  ARRAY['PAS'],
  'any',
  ARRAY['bus_kiosk'],
  'Run interactive in-bus kiosk simulation with route map, PAS audio, and video ads'
)
ON CONFLICT (key) DO UPDATE SET
  category = EXCLUDED.category,
  label = EXCLUDED.label,
  required_modules = EXCLUDED.required_modules,
  module_match_mode = EXCLUDED.module_match_mode,
  required_features = EXCLUDED.required_features,
  description = EXCLUDED.description;

INSERT INTO public.app_maintenance (key, scope, label, description, is_enabled)
VALUES (
  'bus-kiosk',
  'page',
  'Bus Kiosk',
  'Interactive in-bus passenger kiosk simulator (/home/bus-kiosk)',
  false
)
ON CONFLICT (key) DO NOTHING;

-- Kiosk Video Ads playlist table
CREATE TABLE IF NOT EXISTS public.kiosk_video_ads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  route_id uuid REFERENCES public.routes(id) ON DELETE CASCADE,
  title text NOT NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  url text NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kiosk_video_ads_route
  ON public.kiosk_video_ads (route_id, display_order);

CREATE INDEX IF NOT EXISTS idx_kiosk_video_ads_org
  ON public.kiosk_video_ads (organization_id);

ALTER TABLE public.kiosk_video_ads ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'kiosk_video_ads' AND policyname = 'kiosk_video_ads_auth_all'
  ) THEN
    CREATE POLICY kiosk_video_ads_auth_all
      ON public.kiosk_video_ads
      FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- Storage bucket for uploaded MP4 video ads
INSERT INTO storage.buckets (id, name, public)
VALUES ('kiosk-ads', 'kiosk-ads', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'kiosk_ads_public_read'
  ) THEN
    CREATE POLICY kiosk_ads_public_read
      ON storage.objects
      FOR SELECT
      TO public
      USING (bucket_id = 'kiosk-ads');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'kiosk_ads_auth_write'
  ) THEN
    CREATE POLICY kiosk_ads_auth_write
      ON storage.objects
      FOR ALL
      TO authenticated
      USING (bucket_id = 'kiosk-ads')
      WITH CHECK (bucket_id = 'kiosk-ads');
  END IF;
END $$;
