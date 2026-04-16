-- Migration: Harden episodes table and make audio_cache private
-- Date: 2026-04-16
-- Purpose: Prevent anon users from enumerating storage paths via the episodes table and make audio_cache private so objects are only accessible via signed URLs.

BEGIN;

-- 1) Make audio_cache private if it exists and is public
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'audio_cache' AND public = true) THEN
    UPDATE storage.buckets SET public = false WHERE id = 'audio_cache';
  END IF;
END$$;

-- 2) Harden episodes table access
ALTER TABLE IF EXISTS public.episodes ENABLE ROW LEVEL SECURITY;

-- Revoke direct SELECT from anon so public surface is via curated view only
REVOKE SELECT ON public.episodes FROM anon;

-- Create a curated public view that intentionally excludes storage_path and other sensitive columns
CREATE OR REPLACE VIEW public.episodes_public AS
  SELECT
    id,
    reddit_url,
    reddit_url_hash,
    subreddit,
    title,
    audio_url,
    duration_seconds,
    audio_mime_type,
    is_public,
    created_at
  FROM public.episodes
  WHERE is_public = true;

GRANT SELECT ON public.episodes_public TO anon;

-- Ensure owner/admin-only access to the base table via RLS policies (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'episodes_select_owner_admin') THEN
    CREATE POLICY episodes_select_owner_admin
      ON public.episodes
      FOR SELECT
      USING (user_id = auth.uid() OR (SELECT is_admin_user()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'episodes_insert_owner') THEN
    CREATE POLICY episodes_insert_owner
      ON public.episodes
      FOR INSERT
      WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'episodes_update_owner') THEN
    CREATE POLICY episodes_update_owner
      ON public.episodes
      FOR UPDATE
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'episodes_delete_owner') THEN
    CREATE POLICY episodes_delete_owner
      ON public.episodes
      FOR DELETE
      USING (user_id = auth.uid());
  END IF;
END$$;

COMMIT;

-- NOTE: Application owners must review any client-side code that reads storage_path from episodes and switch to episodes_public or request signed URLs from the server or edge function.