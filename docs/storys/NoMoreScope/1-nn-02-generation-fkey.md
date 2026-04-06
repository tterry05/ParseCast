# NN-02: Fix Generation Job Foreign Key Constraint Error

## Metadata
- Stage: Phase 1
- Epic: NoMoreScope
- Priority: 1
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story
As a user, I want to successfully generate episodes without backend database errors.

## Scope
- Resolve the `insert or update on table "generation_jobs" violates foreign key constraint "generation_jobs_anonymous_device_id_fkey"` error.
- Ensure that the anonymous device ID is correctly initialized, passed, and exists in the `anonymous_devices` table before a generation job is submitted.

## Intended Files
- `src/features/generation/...`
- `src/services/anonymous-device.service.ts`
- `src/services/audio.service.ts`
- `supabase/functions/...`

## Validation Checkpoint
- [ ] Trigger an episode generation from a device and verify the job is successfully created in the database without foreign key constraint errors.