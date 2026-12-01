-- ============================================================================
-- Migration: Allow all authenticated users (depot/org/super admins) to read
-- premade_audios when configuring V2 route internal signboard slides.
-- ============================================================================

ALTER TABLE IF EXISTS public.premade_audios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read premade audios" ON public.premade_audios;
CREATE POLICY "Authenticated users can read premade audios"
    ON public.premade_audios
    FOR SELECT
    TO authenticated
    USING (true);

-- Ensure public read access for files under 'audios' bucket (including 'premade/*')
DROP POLICY IF EXISTS "Public read for audios bucket" ON storage.objects;
CREATE POLICY "Public read for audios bucket"
    ON storage.objects
    FOR SELECT
    TO public
    USING (bucket_id = 'audios');
