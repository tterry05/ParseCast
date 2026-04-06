# UAT-06: Align Admin UI and Default Voice Behavior

## Metadata

- Stage: Phase 4
- Epic: UATTesting
- Priority: 6
- Story Type: Feature
- Status: Pending
- Depends On: UAT-05

## User Story

As an admin and app user, I want config changes to show clear save feedback and the chosen default voice to actually appear in the app so admin controls are trustworthy.

## Scope

- Rebuild the web admin config surface so save success and failure are obvious with a small badge or toast-style confirmation.
- Update the web config UI to expose only the config controls the product still supports.
- Make the mobile bootstrap apply the configured default voice from the new config source instead of falling back to Puck.
- Keep the store and screen wiring aligned so create and home screens react to the bootstrapped default voice.
- Ensure the mobile side still honors the admin-controlled app settings after the backend schema change.

## Intended Files

- `projects/parsecastweb/app/admin/**`
- `projects/parsecastweb/src/lib/admin-safety-rules.ts`
- `projects/parsecastweb/src/lib/safety-rules.ts`
- `src/config/client-toggles.ts`
- `src/features/bootstrap/hooks/useBootstrap.ts`
- `src/store/systemSlice.ts`
- `src/store/userSlice.ts`
- `app/(tabs)/create.tsx`
- `app/(tabs)/index.tsx`
- `app/(tabs)/settings.tsx`
- `test/src/config/**`
- `test/src/store/**`
- `test/src/app/**`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Run the config/bootstrap tests that cover default voice parsing and application.
- [ ] Run the repo typecheck and confirm the configured default voice is applied during bootstrap.

