# FP-15: Remove credit pack reference from premium page

## Metadata
- Stage: Final Phase
- Epic: UI/UX Cleanup
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user on the Premium page, I want to only see the current subscription options, so that I'm not confused by retired product offerings.

## Scope and Intent
Remove the "or buy a credit pack" text and related UI elements from the `paywall.tsx` or account screens, as credit packs are no longer a supported feature.

## Implementation Contract

### Product Behavior
- Premium/Paywall screen only shows subscription plans (Monthly/Annual).
- No references to "Credit Packs" remain in the app.

### Technical Implementation
- Audit `app/(modals)/paywall.tsx` and related components for string "credit pack".
- Delete the UI blocks and any dead logic for purchasing credits.

## Acceptance Criteria
1. "Credit pack" text is removed.
2. Only Subscription options remain.
