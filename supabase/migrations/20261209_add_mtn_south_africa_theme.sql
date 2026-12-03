-- ==============================================================================
-- Migration: Add MTN South Africa theme to organizations.default_theme check
-- ==============================================================================

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_default_theme_check;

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
      'midnight-aurora',
      'mtn-south-africa'
    )
  );
