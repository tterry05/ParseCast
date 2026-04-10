# LC-04: Ensure retained config keys are fully implemented

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Config Runtime Integrity
- Priority: 2
- Story Type: Bug
- Status: Done
- Depends On: LC-02

## User Story

As a maintainer, I want every remaining admin config key to map to real runtime behavior so that configuration is predictable and trustworthy.

## Scope

For each key retained in LC-02, verify end-to-end usage in edge functions and client logic. Any key without real runtime behavior must be removed from the schema and admin UI. Explicitly confirm behavior for preroll-related settings and ad reward settings, and eliminate stale knobs that are not fully implemented.

## Intended Files

- `supabase/functions/generate-audio/handler.ts`
- `supabase/functions/_shared/generation-engine.ts`
- `supabase/functions/record-play/index.ts`
- `supabase/functions/revenuecat-webhook/index.ts`
- `src/config/client-toggles.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Every retained key is referenced by active runtime paths and has a deterministic effect.
- [x] Removed keys are absent from config helpers and admin payload parsing.
- [x] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\revenuecat-webhook.test.ts`

## Implementation Plan (prepared before edits)

1. Audit the intended edge/client files and build a retained-key runtime map, including exact code paths for:
   - generation controls (`cache_precedence_mode`, `storage_probe_enabled`, `requested_voice_variant_generation_enabled`, storage tier keys)
   - client safety toggles (`ads_enabled`, banner/session/account/read-only controls)
2. Remove stale client parsing knobs that do not participate in client runtime behavior while still being enforced server-side, and ensure removed keys are no longer parsed by config helpers.
3. Verify preroll and ad-reward runtime integrity explicitly by tracing active edge paths and confirming deterministic enforcement:
   - preroll policy keys consumed by playback ad decision path
   - ad reward increment key consumed by reward application path
4. Re-check intended files for deterministic behavior consistency after edits and update this story + mastercontrol logs with implementation and validation evidence.
5. Run the required validation command:
   - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\revenuecat-webhook.test.ts`

## Implementation Notes

- Reviewed all intended runtime files first:
  - `supabase/functions/generate-audio/handler.ts`
  - `supabase/functions/_shared/generation-engine.ts`
  - `supabase/functions/record-play/index.ts`
  - `supabase/functions/revenuecat-webhook/index.ts`
  - `src/config/client-toggles.ts`
- Removed stale client helper knobs that were not consumed by client runtime state:
  - removed `requested_voice_variant_generation_enabled` and `storage_probe_enabled` from `CLIENT_CONFIG_KEYS`
  - removed both fields from `ClientConfigToggles`, defaults, and `readClientConfigToggles` parsing
- Locked helper behavior with focused tests in `test/src/config/client-toggles.test.ts` so removed server-only keys are not exposed via client config helpers.
- Deterministic retained-key runtime verification:
  - Generation path:
    - `cache_precedence_mode`, `requested_voice_variant_generation_enabled`, `storage_probe_enabled`, and storage tier keys are consumed in `generate-audio/handler.ts` cache selection and persistence flow.
    - `GenerationEngine` shared orchestration keeps deterministic stage execution and selected voice resolution (`resolveSelectedVoiceId`).
  - Record-play path:
    - `record-play/index.ts` retains deterministic idempotent play-count behavior and does not parse stale admin config payload knobs.
  - RevenueCat webhook path:
    - `revenuecat-webhook/index.ts` retains deterministic event-type handling and idempotency; no stale admin config key parsing remains in this payload path.
- Explicit preroll/ad-reward verification:
  - Preroll controls (`preroll_enabled`, `preroll_frequency`, `preroll_cooldown_seconds`, `preroll_daily_cap`, `preroll_timeout_ms`, `preroll_house_ad_*`) are consumed by `supabase/functions/playback-ad-decision/index.ts`.
  - `ad_reward_char_increment` is consumed in `supabase/functions/playback-ad-event/index.ts` when applying reward quota updates.

## Validation Evidence

- `npx jest --runInBand --runTestsByPath test\src\config\client-toggles.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\supabase\functions\revenuecat-webhook.test.ts` ✅
- `npm run --silent typecheck` ✅
