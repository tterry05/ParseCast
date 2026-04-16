-- Migration: Security audit skeleton + initial issues
-- Creates a table to track security issues discovered by automated scans and seeds initial high-priority items.

CREATE TABLE IF NOT EXISTS public.security_audit_issues (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamptz DEFAULT now(),
  severity text NOT NULL,
  summary text NOT NULL,
  detail text NULL,
  remediated boolean DEFAULT false
);

-- Seed initial issues discovered by automated scan
INSERT INTO public.security_audit_issues (severity, summary, detail) VALUES
('critical', 'Service role key found in repository', 'SUPABASE_SECRET_KEY found in ParseCastWeb/.env. Rotate service role key immediately and remove from repo.'),
('high', 'Public storage bucket: audio_cache', 'audio_cache bucket is public=true; if it stores user-generated audio, make private and serve signed URLs.');
