# LC-11: Redesign signed-in account page and premium purchase UX

## Metadata

- Stage: LastChanges Phase
- Epic: Account and Monetization UX
- Priority: 2
- Story Type: Feature
- Status: Pending
- Depends On: LC-15

## User Story

As a signed-in user, I want a clear account screen with premium purchase and subscription management so that I understand my plan and can manage billing confidently.

## Scope

Redesign signed-in account UI to clearly present current subscription status, purchase/manage actions, and entitlement context. Ensure premium actions and labels align with actual monetization backend state. Keep behavior safe for free users and gracefully handle pending/unknown subscription states.

## Intended Files

- `app/(tabs)/account.tsx`
- `src/services/monetization/monetization.service.ts`
- `src/types/monetization.ts`
- `test/src/app/account.settings-shortcut.test.tsx`
- `test/src/app/account.pending-verification.test.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Account screen shows accurate plan status and clear premium management actions.
- [x] Free vs premium behavior matches entitlement data from backend.
- [x] `npx jest --runInBand --runTestsByPath test\src\app\account.settings-shortcut.test.tsx`

