-- Align Gemini text model defaults and model catalog IDs with valid v1beta generateContent model names.

insert into public.remote_config (key, value, is_public, description)
values
  (
    'gemini_text_model',
    '"gemini-3.1-flash-lite-preview"'::jsonb,
    true,
    'Active Gemini text-out model for story rewrite and future text workloads'
  ),
  (
    'gemini_model_presets',
    $$
    {
      "recommended": {
        "textModel": "gemini-3.1-flash-lite-preview",
        "ttsModel": "gemini-2.5-flash-preview-tts"
      },
      "textModels": [
        { "id": "gemini-3.1-flash-lite-preview", "label": "Gemini 3.1 Flash-Lite Preview", "rpm": 15, "tpm": 250000, "rpd": 500 },
        { "id": "gemini-3-flash-preview", "label": "Gemini 3 Flash Preview", "rpm": 5, "tpm": 250000, "rpd": 20 },
        { "id": "gemini-2.5-flash-lite", "label": "Gemini 2.5 Flash Lite", "rpm": 10, "tpm": 250000, "rpd": 20 },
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
on conflict (key) do update
set
  value = excluded.value,
  is_public = excluded.is_public,
  description = excluded.description,
  effective_at = now(),
  version = public.remote_config.version + 1;
