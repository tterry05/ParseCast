# NN-10: Implement Report Issue Feature

## Metadata
- Stage: Phase 3
- Epic: NoMoreScope
- Priority: 3
- Story Type: Feature
- Status: Pending
- Depends On: none

## User Story
As a user, I want to report issues easily from the app, and as an admin, I want to track these issues on the website.

## Scope
- Add a simple table in the Supabase database for reported issues.
- Add a "Report Issue" feature in the app (e.g. on settings or a modal).
- Create a simple UI on the admin page (`projects/parsecastweb`) to view issues with a checkbox to mark them as done.

## Intended Files
- `supabase/migrations/...`
- `app/(tabs)/settings.tsx` or similar
- `projects/parsecastweb/src/app/...`

## Validation Checkpoint
- [ ] Submit an issue via the app.
- [ ] Open the web admin page, verify the issue appears, and successfully check it off as done.