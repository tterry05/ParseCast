-- Migration: Harden profiles privileged field updates
-- Prevent non-admin users from updating privileged fields such as role, is_premium, credit_balance, premium_expires_at, download_quota_bytes.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy WHERE polname = 'profiles_update_privileged_admin_only'
  ) THEN
    CREATE POLICY profiles_update_privileged_admin_only
      ON public.profiles
      FOR UPDATE
      USING (is_admin_user())
      WITH CHECK (is_admin_user());
  END IF;
END$$;
