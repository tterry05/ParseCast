---
applyTo: "**/*"
excludeAgent: "code-review"
---

# Phase Gate Instructions

The ThreadCast spec defines mandatory human checkpoints. When implementation reaches a pause point, stop coding and request the required human inputs.

- Pause Point 1: request `SUPABASE_URL` + `SUPABASE_ANON_KEY` and confirmation to proceed with SQL generation.
- Pause Point 2: request confirmation SQL was applied plus edge secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) configured in Supabase.
- Pause Point 3: request RevenueCat public keys and AdMob App IDs before final release validation.

Do not bypass or auto-fill missing secrets.
