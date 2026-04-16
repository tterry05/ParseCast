-- Migration: Restrict SELECT on reported_issues to admins or the reporter
-- Date: 2026-04-16

BEGIN;

ALTER TABLE IF EXISTS public.reported_issues ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'reported_issues_select_admin_or_reporter') THEN
    CREATE POLICY reported_issues_select_admin_or_reporter ON public.reported_issues
      FOR SELECT
      USING (
        (SELECT is_admin_user()) OR (reporter_user_id IS NOT NULL AND reporter_user_id = auth.uid())
      );
  END IF;
END$$;

COMMIT;