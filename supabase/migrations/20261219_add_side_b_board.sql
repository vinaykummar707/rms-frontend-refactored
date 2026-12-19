-- ==============================================================================
-- Migration: Add Side B Board Column (`side_b`) to `public.routes`
-- Additive only — preserves existing `side` column as Side A with zero breakage.
-- ==============================================================================

ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS side_b JSONB NOT NULL DEFAULT '[]'::jsonb;
