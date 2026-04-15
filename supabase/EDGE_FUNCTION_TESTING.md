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

- Authenticated user (any valid JWT): `config-client`, `usage-quota`, `generate-audio`, `generation-jobs`, `hot-stories-current`, `toggle-episode-like`, `playback-ad-decision`, `playback-ad-event`
- Admin or owner role (`profiles.role`): `admin-dashboard-snapshot`, `admin-safety-rules-update`
- Any authenticated user: `lockdown-status`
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
- What it does: returns the public `app_control_config` payload used by the client.

## `usage-quota`

- Request type: `GET` or `POST`
- Headers: `Authorization`
- Body: none
- Query params: none
- What it does: returns daily usage counters (`usedToday`, `dailyLimit`, `remaining`, `resetAt`) for the caller.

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
  "statuses": ["pending", "in_progress", "succeeded", "failed"],
  "limit": 25
}
```

- Query params: none
- What it does:
  - `submit`: normalizes Reddit URL, enqueues generation, and immediately returns a pending job payload.
  - `list`: returns recent jobs for the caller so clients can poll for completion/failure.
- Job processing runs asynchronously in `generation-jobs` and executes the shared `GenerationEngine` pipeline directly; completed jobs include `episodeId`.

## Lemonfox critical E2E runner (app-accurate submit + persistence checks)

Run this from the ParseCast repo root to exercise the same submit contract used by the app and verify both DB + storage persistence:

```bash
npm run lemonfox:e2e:generation-jobs
```

Optional override to force a specific Reddit post:

```bash
npm run lemonfox:e2e:generation-jobs -- --reddit-url "https://www.reddit.com/r/tifu/comments/<postId>/..."
```

What the runner does:
- Authenticates (UAT user credentials if provided, otherwise anonymous session + `x-parsecast-anonymous-device-id`).
- Supports an opt-in fallback for constrained test environments: set `UAT_ALLOW_EPHEMERAL_USER=1` (and optionally `UAT_PREFER_EPHEMERAL_USER=1`) to use a temporary seeded user instead of anonymous auth.
- Fetches Reddit JSON locally and builds the inline `reddit` payload the app submits through `audio.service.submitGenerationJob`.
- Calls `generation-jobs` with `mode: "submit"` and app-shaped fields (`redditUrl`, `voiceId`, `generationMode`, `triggerSource`, `requestId`, `reddit`).
- Polls `mode: "list"` until the queued job resolves to `succeeded` with `episodeId`.
- Verifies `public.episodes` row metadata (`generation_mode`, `voice_id`, hash/model/prompt/storage fields).
- Downloads the generated storage object and verifies byte length is greater than zero.

Required env for the runner:
- `EXPO_PUBLIC_SUPABASE_URL` or `SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` or `SUPABASE_ANON_KEY`
- `SUPABASE_SECRET_KEY`, `SERVICE_ROLE_KEY`, or `SUPABASE_SERVICE_ROLE_KEY`

Optional auth env:
- `UAT_USER_EMAIL` + `UAT_USER_PASSWORD` (otherwise anonymous auth is used)
- `UAT_DEVICE_ID` or `UAT_ANON_DEVICE_ID` (optional explicit device id; auto-generated if omitted)
- `UAT_ALLOW_EPHEMERAL_USER=1` (allow temporary seeded-user fallback when anonymous auth is unsuitable)
- `UAT_PREFER_EPHEMERAL_USER=1` (force seeded-user fallback; requires `UAT_ALLOW_EPHEMERAL_USER=1`)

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

## `admin-dashboard-snapshot`

- Request type: `GET` or `POST`
- Headers: `Authorization`
- Role: admin/owner
- Body: none
- Query params: none
- What it does: returns the current admin config snapshot, recent admin audit log entries, and owner-only lockdown state.

## Manual curation endpoints

The old manual curation run/publish endpoints were removed from the active deploy set. Hot Stories now ships through the automated pipeline and the admin console no longer exposes curation controls.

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
- `409`: conflict from a guarded admin workflow
- `500`: internal/server configuration error

## 6) Quick test flow in Supabase dashboard

1. Open **Edge Functions** in Supabase.
2. Pick a function, choose request method above.
3. Add headers (`Authorization`, and `Content-Type` for JSON POST).
4. Paste JSON body when required.
5. Leave query params empty.
6. Send request and confirm status/body against expected behavior above.

## 7) Required rollout order for Lemonfox changes

Always deploy in this order:

```bash
npx --yes supabase db push
npm run supabase:deploy:functions
npm run lemonfox:e2e:generation-jobs
```
