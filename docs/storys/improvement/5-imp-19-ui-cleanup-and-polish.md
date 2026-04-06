# IMP-19: UI Cleanup (Create Screen, Voice Badges, Podcast Label)

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX Polish & Feature Updates
- Priority: 2
- Story Type: Cleanup
- Status: Completed
- Depends On: none

## User Story
As a user, I want a polished UI where badges don't overlap and screens are clear of irrelevant content.

## Scope
- **Create Screen**: Remove the "Now Playing" card from the `Create` screen.
- **Voice Badges**: Fix badge overlap for long voice names on the `Voice Settings` screen.
- **Podcast Label**: Add "(Experimental)" label to the Podcast mode selection.

## Implementation Steps
1. [x] Remove the retired `Now Playing` card and related save/open CTA block from `app/(tabs)/create.tsx`.
2. [x] Update `Voice Settings` voice-header and badge layout styles in `app/(tabs)/settings.tsx` to prevent long-name collisions.
3. [x] Keep Podcast mode explicitly labeled as `Podcast Mode (Experimental)` on Create.

## Acceptance Criteria
- [x] `Create` screen is cleaner and more focused.
- [x] `Voice Settings` screen handles long names gracefully without overlap.
- [x] Users understand Podcast mode is experimental.
- [x] UI is polished and professional.

## Changes Made
- Removed the `Now Playing` card block from Create and deleted now-playing-only state/style wiring.
- Preserved `Podcast Mode (Experimental)` copy in Create mode options and added test coverage for the exact label.
- Updated voice option layout styles (`voiceHeader`, `voiceBadges`, `voiceLabel`) to use wrap-friendly behavior for long labels and badge combinations.
- Added focused regression coverage for:
  - Create podcast toggle label/paywall trigger + retired now-playing card absence.
  - Voice settings long-name/badge visibility behavior.

## Validation
- `npm run --silent typecheck` ✅
- `npx jest --runInBand --runTestsByPath test\src\app\paywall-route-triggers.test.tsx test\src\app\settings.voice-preview.test.tsx` ✅

## Files Updated
- `app/(tabs)/create.tsx`
- `app/(tabs)/settings.tsx`
- `test/src/app/paywall-route-triggers.test.tsx`
- `test/src/app/settings.voice-preview.test.tsx`
- `docs/storys/improvement/5-imp-19-ui-cleanup-and-polish.md`
