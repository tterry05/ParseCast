# LP-15: Remove Stale "Credit Pack" References from Premium Page

## Metadata
- Stage: Launch Phase
- Epic: UI/UX Polish
- Priority: 2
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a user browsing the Premium page, I only want to see the current subscription offer without references to retired features like credit packs.

## Scope
- Remove the "or buy a credit pack" copy and any associated purchase controls from the Parsecast Premium page.
- Ensure the page focuses exclusively on the subscription offering.

## Acceptance Criteria
- [x] No "credit pack" references remain on the Premium page.

## Live Session Logs
- Completed: Refactored paywall package filtering into `src/features/monetization/paywall-package-filter.ts` so the Premium page only selects subscription-style offerings by premium keywords and no longer relies on credit-pack matching logic.
- Completed: Updated `app/(modals)/paywall.tsx` to use the shared subscription filter both for rendering and "no options available" error-state handling.
- Completed: Added regression coverage in `test/src/features/monetization/paywall-package-filter.test.ts` to verify premium-package inclusion and retired credit-pack exclusion.
