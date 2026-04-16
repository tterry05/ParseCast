-- Migration: Enforce owner-only RLS for playlists and playlist_items
-- Date: 2026-04-16

BEGIN;

ALTER TABLE IF EXISTS public.playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.playlist_items ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlists_insert_owner') THEN
    CREATE POLICY playlists_insert_owner
      ON public.playlists
      FOR INSERT
      WITH CHECK ((user_id = auth.uid()) AND (is_system IS NOT TRUE));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlists_select_owner_or_system') THEN
    CREATE POLICY playlists_select_owner_or_system
      ON public.playlists
      FOR SELECT
      USING (is_system = true OR user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlists_update_owner') THEN
    CREATE POLICY playlists_update_owner
      ON public.playlists
      FOR UPDATE
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlists_delete_owner') THEN
    CREATE POLICY playlists_delete_owner
      ON public.playlists
      FOR DELETE
      USING (user_id = auth.uid());
  END IF;

  -- playlist_items must reference a playlist owned by the acting user
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlist_items_insert_owner') THEN
    CREATE POLICY playlist_items_insert_owner
      ON public.playlist_items
      FOR INSERT
      WITH CHECK (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_items.playlist_id AND p.user_id = auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlist_items_select_owner') THEN
    CREATE POLICY playlist_items_select_owner
      ON public.playlist_items
      FOR SELECT
      USING (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_items.playlist_id AND p.user_id = auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlist_items_update_owner') THEN
    CREATE POLICY playlist_items_update_owner
      ON public.playlist_items
      FOR UPDATE
      USING (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_items.playlist_id AND p.user_id = auth.uid()))
      WITH CHECK (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_items.playlist_id AND p.user_id = auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'playlist_items_delete_owner') THEN
    CREATE POLICY playlist_items_delete_owner
      ON public.playlist_items
      FOR DELETE
      USING (EXISTS (SELECT 1 FROM public.playlists p WHERE p.id = playlist_items.playlist_id AND p.user_id = auth.uid()));
  END IF;
END$$;

COMMIT;