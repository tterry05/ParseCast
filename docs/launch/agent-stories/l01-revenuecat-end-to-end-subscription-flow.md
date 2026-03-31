# L01 - RevenueCat End-to-End Subscription Flow

## Objective

Implement and verify full subscription lifecycle for ParseCast users.

## Scope

In scope:

- paywall/upgrade UX
- product loading from RevenueCat offerings
- purchase action
- restore action
- entitlement sync and state propagation
- user-facing error handling
- tests and type-safe interfaces

Out of scope:

- pricing strategy experiments
- marketing paywall copy optimization

## Required Inputs (human-provided)

- RevenueCat public SDK keys (iOS + Android)
- RevenueCat project/app mapping confirmation
- product IDs and offering identifiers
- store-side product readiness confirmation

## Implementation Steps (agent)

1. Add/extend RevenueCat service methods for purchase and restore paths.
2. Add typed domain models for purchase lifecycle states.
3. Implement paywall surface in app routes/settings/account.
4. Wire purchase/restore actions to service methods.
5. Refresh entitlement and user monetization state after purchase/restore.
6. Gate premium features from entitlement state (single source of truth).
7. Add explicit error handling and user guidance for cancellations/failures.
8. Add tests for success/failure/cancelled/restore paths.
9. Validate with typecheck and test suite.

## Validation Steps

- Manual:
  - free -> purchase -> pro
  - reinstall -> restore -> pro
  - cancelled purchase -> no entitlement change
- Automated:
  - `npm run typecheck`
  - `npm run test -- --runInBand`

## Completion Criteria

- User purchase and restore both work.
- `pro_access` entitlement consistently reflected in app behavior.
- No blocker errors in normal and degraded flows.
