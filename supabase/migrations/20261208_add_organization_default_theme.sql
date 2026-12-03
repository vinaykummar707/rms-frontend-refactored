-- ==============================================================================
-- Migration: Organization Default Theme Assignment
-- Adds default_theme column on public.organizations constrained to the 16
-- supported multi-theme design system IDs (NULL = platform default / user choice).
-- ==============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS default_theme TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organizations_default_theme_check'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_default_theme_check
      CHECK (
        default_theme IS NULL OR default_theme IN (
          'premium-enterprise',
          'vivid-saas',
          'rich-automotive',
          'dark-premium',
          'ocean-blue',
          'royal-amethyst',
          'forest-sage',
          'solar-amber',
          'rose-quartz',
          'nordic-frost',
          'graphite-pro',
          'cyber-indigo',
          'terracotta-studio',
          'electric-cobalt',
          'champagne-luxe',
          'midnight-aurora'
        )
      );
  END IF;
END $$;
