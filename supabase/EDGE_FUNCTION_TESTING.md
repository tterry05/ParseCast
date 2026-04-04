# Edge Function Testing Guide (Supabase Dashboard)

This guide explains how to test every Edge Function in this repo from Supabase, including request type, headers, body, query params, and what each endpoint does.

## 1) Base URL

- Remote: `https://<project-ref>.supabase.co/functions/v1/<function-name>`
- Local: `http://127.0.0.1:54321/functions/v1/<function-name>`

## 2) Common headers

Use these headers unless noted otherwise:

- `Authorization: Bearer <user_access_token>` (required for all functions)
- `Content-Type: application/json` (required for POST requests with JSON body)

Anonymous-session-only header:

- `x-parsecast-anonymous-device-id: <uuid>`
  - Required when using an **anonymous JWT** on endpoints that enforce anonymous device identity (`usage-quota`, `generate-audio`, `generation-jobs`).

## 3) Roles required

- Authenticated user (any valid JWT): `config-client`, `usage-quota`, `search-story`, `submit-story`, `generate-audio`, `generation-jobs`, `hot-stories-current`, `playback-ad-decision`, `playback-ad-event`
- Authenticated user (any valid JWT): `config-client`, `usage-quota`, `search-story`, `submit-story`, `generate-audio`, `generation-jobs`, `hot-stories-current`, `toggle-episode-like`, `playback-ad-decision`, `playback-ad-event`
- Admin or owner role (`profiles.role`): all `admin-*` endpoints except kill switch
- Owner role only: `admin-kill-switch-toggle`

If your token is valid but role is missing, admin/owner endpoints return `403`.

## 4) Query params

No Edge Function currently reads URL query params. Keep query params empty for all tests.

---

## Endpoint reference

## `config-client`

- Request type: `GET` or `POST`
- Headers: `Authorization`
- Body: none
- Query params: none
- What it does: returns public `remote_config` + `feature_flags` merged into a client config payload.

## `usage-quota`

- Request type: `GET` or `POST`
- Headers: `Authorization`
- Body: none
- Query params: none
- What it does: returns daily usage counters (`usedToday`, `dailyLimit`, `remaining`, `resetAt`) for the caller.

## `search-story`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Body:

```json
{
  "query": "Seed",
  "subreddit": "r/parsecast"
}
```

- Query params: none
- What it does: searches existing cached episodes by title (`query` min length 3), optional exact subreddit filter.

## `submit-story`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Body:

```json
{
  "inputText": "https://www.reddit.com/r/parsecast/comments/pc1001/",
  "inputType": "url"
}
```

- Allowed `inputType`: `url`, `title`, `query`, `share`, `clipboard`, `surprise`
- Query params: none
- What it does: stores story intake request; normalizes/hash-resolves URL inputs when applicable.

## `generate-audio`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Body:

```json
{
  "redditUrl": "https://www.reddit.com/r/parsecast/comments/pc1001/",
  "voiceId": "Puck",
  "requestId": "manual-test-001"
}
```

- Query params: none
- What it does:
  - Canonicalizes Reddit URL + hashes it
  - Checks cache and quota
  - Returns cached episode on hit, or generates audio (Gemini), uploads to storage, and inserts episode on miss

## `generation-jobs`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Body (submit):

```json
{
  "mode": "submit",
  "redditUrl": "https://www.reddit.com/r/parsecast/comments/pc1001/",
  "voiceId": "Puck",
  "generationMode": "podcast",
  "podcastHostVoiceId": "Puck",
  "podcastGuestVoiceId": "Kore",
  "triggerSource": "home",
  "requestId": "manual-job-001"
}
```

- Body (list):

```json
{
  "mode": "list",
  "statuses": ["queued", "running", "succeeded", "failed"],
  "limit": 25
}
```

- Query params: none
- What it does:
  - `submit`: normalizes Reddit URL, enqueues generation, and immediately returns a queued job payload.
  - `list`: returns recent jobs for the caller so clients can poll for completion/failure.
  - Job processing runs asynchronously and calls `generate-audio`; completed jobs include `episodeId`.

## `hot-stories-current`

- Request type: `GET` or `POST`
- Headers: `Authorization`
- Body: none
- Query params: none
- What it does: returns currently published weekly hot story picks.

## `toggle-episode-like`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Body:

```json
{
  "episodeId": "4d95e17d-4f65-4a6f-b5b4-14fb0e6605ab"
}
```

- Optional body field:
  - `like: true|false` to force state instead of toggling.
- Query params: none
- What it does:
  - Toggles (or sets) the current user's like for an episode.
  - Recomputes `episodes.like_count` from `episode_likes`.
  - Returns `{ episodeId, liked, likeCount, changed, updatedAt }`.

## `playback-ad-decision`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Body:

```json
{
  "requestId": "preroll-manual-001",
  "episodeId": "episode-123",
  "sessionPrerollCount": 1,
  "dailyPrerollCount": 0,
  "lastPrerollServedAt": null
}
```

- Query params: none
- What it does:
  - Evaluates free-tier pre-roll eligibility using feature flag + remote config policy
  - Suppresses ads for Pro users
  - Returns ad creative when eligible (house ad fallback)
  - Always returns policy values (`cooldownSeconds`, `frequencyCap`, `dailyCap`, `timeoutMs`)

## `playback-ad-event`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Body:

```json
{
  "requestId": "preroll-manual-001",
  "eventName": "preroll_requested",
  "episodeId": "episode-123",
  "adId": "house-default",
  "reason": "manual-test",
  "elapsedMs": 1200
}
```

- Allowed `eventName`: `preroll_requested`, `preroll_played`, `preroll_failed`, `content_playback_started`
- Query params: none
- What it does: writes immutable pre-roll telemetry for decision, playback, failure, and content-start paths.

Rewarded-generation event names are also accepted:
- `generation_reward_ad_requested`
- `generation_reward_ad_loaded`
- `generation_reward_ad_failed`
- `generation_reward_ad_completed`

---

## Admin endpoints

## `admin-config-update`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: admin/owner
- Body:

```json
{
  "key": "hard_daily_limit",
  "value": 50
}
```

- Query params: none
- What it does: upserts one `remote_config` key/value and writes an audit log.
- Notes:
  - `hard_daily_limit` must be positive integer
  - `cache_precedence_mode` must be one of:
    - `return_cached_any_voice`
    - `match_requested_voice`
    - `prefer_requested_voice_with_budget_guard`
  - `gemini_text_model` and `gemini_tts_model` are validated against allowlists

## `admin-feature-flag-update`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: admin/owner
- Body:

```json
{
  "key": "voice_picker_v2",
  "enabled": true
}
```

- Query params: none
- What it does: upserts one feature flag and writes an audit log.

## `admin-curation-run-now`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: admin/owner
- Body:

```json
{
  "dryRun": false
}
```

- Query params: none
- What it does: starts a manual curation run and returns a `runId` for publishing explicit admin picks.
- Notes:
  - Returns `409` if another run is already `running`.

## `admin-curation-publish`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: admin/owner
- Body:

```json
{
  "runId": "f74c3b35-fed6-44b8-bbe9-75e8169b4103",
  "picks": [
    {
      "rank": 1,
      "episodeId": "4d95e17d-4f65-4a6f-b5b4-14fb0e6605ab",
      "reason": "High signal, strong listener value."
    },
    {
      "rank": 2,
      "title": "Manual story title",
      "subreddit": "r/example",
      "reason": "Important topic this week."
    },
    {
      "rank": 3,
      "episodeId": "6f8a1188-44cc-4426-8a3f-bf9328af6dfb",
      "reason": "Great pacing and relevance."
    },
    {
      "rank": 4,
      "episodeId": "31f45135-6d18-46be-a126-af56e9835d35",
      "reason": "Community interest remained high."
    },
    {
      "rank": 5,
      "title": "Another manual story",
      "subreddit": "r/news",
      "reason": "Completes a balanced weekly mix."
    }
  ]
}
```

- Query params: none
- What it does: validates exactly 5 manual picks, derives metadata from episode IDs when possible, publishes weekly picks, and marks run complete.
- Notes:
  - Requires exactly 5 picks.
  - Ranks must be unique and cover `1..5`.
  - Each pick requires `reason`.
  - Each pick requires either:
    - `episodeId` (title/subreddit can be derived from `episodes`), or
    - manual `title` + `subreddit`.

## `admin-voice-policy-update`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: admin/owner
- Body:

```json
{
  "mode": "return_cached_any_voice",
  "voiceGenerationAllowedOnCacheHit": false,
  "voiceGenerationProOnly": false,
  "maxVoiceVariantsPerStory": 3,
  "defaultVoiceId": "Puck"
}
```

- Query params: none
- What it does: updates voice/cache precedence policy config keys and writes an audit log.

## `admin-rate-policy-update`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: admin/owner
- Body:

```json
{
  "hardDailyLimit": 50,
  "countCacheHitAsUsage": false,
  "adminRateLimitExempt": true
}
```

- Query params: none
- What it does: updates quota/rate policy config keys and writes an audit log.
- Notes:
  - `hardDailyLimit` is required and must be positive integer.

## `admin-safety-rules-update`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: admin/owner
- Body:

```json
{
  "minimumTextLength": 0,
  "nsfwAllowed": false
}
```

- Query params: none
- What it does: updates moderation/safety config keys and writes an audit log.
- Notes:
  - `minimumTextLength` (if sent) must be non-negative integer.
  - At least one field must be provided.

## `admin-kill-switch-toggle`

- Request type: `POST`
- Headers: `Authorization`, `Content-Type`
- Role: owner
- Body:

```json
{
  "enabled": false,
  "reason": "manual test"
}
```

- Query params: none
- What it does: toggles global admin lockdown state in `admin_lockdown` and writes an audit log.

---

## 5) Common failure codes while testing

- `401`: missing/invalid JWT
- `403`: role not sufficient (admin/owner required)
- `405`: wrong HTTP method
- `400`: request validation failed
- `409`: curation run conflict (`admin-curation-run-now`)
- `500`: internal/server configuration error

## 6) Quick test flow in Supabase dashboard

1. Open **Edge Functions** in Supabase.
2. Pick a function, choose request method above.
3. Add headers (`Authorization`, and `Content-Type` for JSON POST).
4. Paste JSON body when required.
5. Leave query params empty.
6. Send request and confirm status/body against expected behavior above.
