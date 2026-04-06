# NN-11: Implement NSFW/Swearing Content Filter and Policy

## Metadata
- Stage: Phase 3
- Epic: NoMoreScope
- Priority: 3
- Story Type: Feature
- Status: Pending
- Depends On: none

## User Story
As a user, I want the option to block bad language, and as an admin, I want to prevent inappropriate content generation.

## Scope
- Add a step in the Gemini transcription creation to detect swearing and set a boolean flag.
- Backfill the database by marking existing episodes with swearing=true.
- Add settings in the app on "Hot This Week" and "Settings" pages to block bad language.
- Add admin controls on the website to completely block NSFW content.
- Update Terms of Use in the app.
- If a user uploads content that is NSFW, refund their credit and notify them it isn't appropriate.

## Intended Files
- `supabase/functions/...` (Gemini transcription)
- `supabase/migrations/...`
- `app/(tabs)/settings.tsx`, `src/features/hot-stories/...`
- `projects/parsecastweb/src/app/...`

## Validation Checkpoint
- [ ] Toggle "block bad language" in the app and verify swearing episodes are hidden.
- [ ] Upload an NSFW text to generate, verify it is blocked, the user is notified, and credit is refunded.