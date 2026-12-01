-- ============================================================================
-- Migration: Allow authenticated users to upload & delete on-demand slogan
-- audio files inside the 'audios' storage bucket (under slogans/*).
-- ============================================================================

DROP POLICY IF EXISTS "Authenticated users can upload to audios bucket" ON storage.objects;
CREATE POLICY "Authenticated users can upload to audios bucket"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (bucket_id = 'audios');

DROP POLICY IF EXISTS "Authenticated users can update audios bucket" ON storage.objects;
CREATE POLICY "Authenticated users can update audios bucket"
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (bucket_id = 'audios')
    WITH CHECK (bucket_id = 'audios');

DROP POLICY IF EXISTS "Authenticated users can delete from audios bucket" ON storage.objects;
CREATE POLICY "Authenticated users can delete from audios bucket"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (bucket_id = 'audios');
