-- Migration: Harden user-scoped tables (user_library, downloaded_episodes, user_quotas)
-- Date: 2026-04-16

BEGIN;

ALTER TABLE IF EXISTS public.user_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.downloaded_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_quotas ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'user_library_select_owner') THEN
    CREATE POLICY user_library_select_owner ON public.user_library
      FOR SELECT USING ((SELECT auth.uid() IS NOT NULL) AND (user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'user_library_insert_owner') THEN
    CREATE POLICY user_library_insert_owner ON public.user_library
      FOR INSERT WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'user_library_update_owner') THEN
    CREATE POLICY user_library_update_owner ON public.user_library
      FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'user_library_delete_owner') THEN
    CREATE POLICY user_library_delete_owner ON public.user_library
      FOR DELETE USING (user_id = auth.uid());
  END IF;

  -- downloaded_episodes
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'downloaded_episodes_select_owner') THEN
    CREATE POLICY downloaded_episodes_select_owner ON public.downloaded_episodes
      FOR SELECT USING ((SELECT auth.uid() IS NOT NULL) AND (user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'downloaded_episodes_insert_owner') THEN
    CREATE POLICY downloaded_episodes_insert_owner ON public.downloaded_episodes
      FOR INSERT WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'downloaded_episodes_update_owner') THEN
    CREATE POLICY downloaded_episodes_update_owner ON public.downloaded_episodes
      FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'downloaded_episodes_delete_owner') THEN
    CREATE POLICY downloaded_episodes_delete_owner ON public.downloaded_episodes
      FOR DELETE USING (user_id = auth.uid());
  END IF;

  -- user_quotas
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'user_quotas_select_owner') THEN
    CREATE POLICY user_quotas_select_owner ON public.user_quotas
      FOR SELECT USING ((SELECT auth.uid() IS NOT NULL) AND (user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'user_quotas_insert_owner') THEN
    CREATE POLICY user_quotas_insert_owner ON public.user_quotas
      FOR INSERT WITH CHECK (user_id = auth.uid());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'user_quotas_update_owner') THEN
    CREATE POLICY user_quotas_update_owner ON public.user_quotas
      FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
  END IF;
END$$;

COMMIT;