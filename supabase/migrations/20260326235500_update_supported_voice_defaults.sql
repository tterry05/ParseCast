-- Align default and premium voice configuration with bundled Gemini voices.
insert into public.remote_config (key, value, is_public, description)
values
  ('default_voice_id', '"Puck"'::jsonb, true, 'Default Gemini voice'),
  ('premium_voice_allowlist', '["Kore","Iapetus","Sulafat","Umbriel","Laomedeia","Leda","Pulcherrima","Zephyr"]'::jsonb, true, 'Voices gated to pro users'),
  ('available_voices_free', '["Puck"]'::jsonb, true, 'Voice IDs available to free tier users'),
  ('available_voices_pro', '["Puck","Kore","Iapetus","Sulafat","Umbriel","Laomedeia","Leda","Pulcherrima","Zephyr"]'::jsonb, true, 'Voice IDs available to pro tier users')
on conflict (key) do update
set
  value = excluded.value,
  is_public = excluded.is_public,
  description = excluded.description,
  version = public.remote_config.version + 1,
  effective_at = now();
