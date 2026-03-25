-- Add Gemini model controls for admin-managed remote configuration.
-- These defaults are aligned to currently available rate limits.

insert into public.remote_config (key, value, is_public, description)
values
  (
    'gemini_text_model',
    '"gemini-3.1-flash-lite"'::jsonb,
    true,
    'Active Gemini text-out model for story rewrite and future text workloads'
  ),
  (
    'gemini_tts_model',
    '"gemini-2.5-flash-preview-tts"'::jsonb,
    true,
    'Active Gemini TTS/audio model for narration generation'
  ),
  (
    'gemini_model_presets',
    $$
    {
      "recommended": {
        "textModel": "gemini-3.1-flash-lite",
        "ttsModel": "gemini-2.5-flash-preview-tts"
      },
      "textModels": [
        { "id": "gemini-3.1-flash-lite", "label": "Gemini 3.1 Flash Lite", "rpm": 15, "tpm": 250000, "rpd": 500 },
        { "id": "gemini-2.5-flash-lite", "label": "Gemini 2.5 Flash Lite", "rpm": 10, "tpm": 250000, "rpd": 20 },
        { "id": "gemini-3-flash", "label": "Gemini 3 Flash", "rpm": 5, "tpm": 250000, "rpd": 20 },
        { "id": "gemini-2.5-flash", "label": "Gemini 2.5 Flash", "rpm": 5, "tpm": 250000, "rpd": 20 }
      ],
      "ttsModels": [
        {
          "id": "gemini-2.5-flash-preview-tts",
          "label": "Gemini 2.5 Flash TTS (preview model id)",
          "rpm": 3,
          "tpm": 10000,
          "rpd": 10
        },
        {
          "id": "gemini-2.5-flash-tts",
          "label": "Gemini 2.5 Flash TTS",
          "rpm": 3,
          "tpm": 10000,
          "rpd": 10
        }
      ]
    }
    $$::jsonb,
    true,
    'Prefilled Gemini model options and quota metadata for admin controls'
  )
on conflict (key) do nothing;
