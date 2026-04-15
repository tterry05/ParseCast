-- Lemonfox config cleanup (backward-safe)
-- Keep existing storage keys in app_control_config so deployed edge functions and clients
-- continue reading the same columns while admin/UI surfaces move to narration/podcast terminology.

-- Default narration should use a Lemonfox voice. Keep legacy column name for compatibility.
update public.app_control_config
set default_voice_id = 'Heart'
where id = 1
  and coalesce(default_voice_id, '') in ('', 'Puck');

comment on column public.app_control_config.default_voice_id
  is 'Default narration voice ID (legacy key retained for backward compatibility).';

comment on column public.app_control_config.premium_voice_allowlist
  is 'Allowed narration voice IDs for premium users (legacy key retained for backward compatibility).';

comment on column public.app_control_config.gemini_text_model
  is 'Gemini model used for podcast dialogue generation.';

comment on column public.app_control_config.gemini_tts_model
  is 'Gemini model used for podcast voice synthesis.';
