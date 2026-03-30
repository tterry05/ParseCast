-- Ensure Gemini text model defaults to an allowlisted value used by generate-audio transcript pass.
insert into public.remote_config (key, value, is_public, description)
values
  (
    'gemini_text_model',
    '"gemini-3.1-flash-lite"'::jsonb,
    true,
    'Active Gemini text-out model for story rewrite and future text workloads'
  )
on conflict (key) do update
set
  value = excluded.value,
  is_public = excluded.is_public,
  description = excluded.description,
  effective_at = now(),
  version = public.remote_config.version + 1;
