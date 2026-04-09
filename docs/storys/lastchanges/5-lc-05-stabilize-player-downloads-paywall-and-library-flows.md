# LC-05: Implement same-voice cache-hit refund and library auto-add

## Metadata

- Stage: LastChanges Phase
- Epic: Generation Cache UX and Credits
- Priority: 3
- Story Type: Feature
- Status: In Progress
- Depends On: LC-04

## User Story

As a listener, I want cache-hit generations to automatically refund consumed credit and add the episode to my library so that duplicate requests feel instant and fair.

## Scope

When generation is requested and a cached episode already exists for the same canonical Reddit URL hash and same voice, return a cache-hit response that includes refund messaging, ensure entitlement credit is refunded if consumed, and add the episode to the requesting user library idempotently. Update mobile flows to show clear user feedback and refresh library/create state accordingly.

## Intended Files

- `supabase/functions/generate-audio/handler.ts`
- `supabase/functions/_shared/entitlement-refund.ts`
- `src/services/parsecast.service.ts`
- `src/features/generation/hooks/useGenerateAudio.ts`
- `src/services/library.service.ts`
- `app/(tabs)/create.tsx`
- `app/(tabs)/library.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Cache-hit generation with matching voice returns explicit refund + library-add result payload.
- [ ] Library screen reflects auto-added episode without manual refresh.
- [ ] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\generate-audio.security.test.ts`
- [ ] `npx jest --runInBand --runTestsByPath test\src\features\generation\useGenerateAudio.test.ts`

