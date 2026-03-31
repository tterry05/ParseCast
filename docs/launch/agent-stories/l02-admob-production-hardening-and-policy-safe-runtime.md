# L02 - AdMob Production Hardening and Policy-Safe Runtime

## Objective

Ensure ad runtime is stable, policy-compliant, and aligned with free/pro product behavior.

## Scope

In scope:

- startup ad initialization strategy
- rewarded and pre-roll runtime validation
- free/pro ad behavior consistency
- fallback behavior on no-fill/error/timeout
- event instrumentation and QA checks

Out of scope:

- new ad formats beyond current product intent

## Required Inputs (human-provided)

- production AdMob app IDs and ad unit IDs per platform
- any policy/legal constraints requiring additional copy or disclosures

## Implementation Steps (agent)

1. Verify ad service initialization lifecycle and make deterministic.
2. Ensure production IDs are loaded for release profiles.
3. Harden reward flow outcome handling and benefit granting logic.
4. Validate pre-roll flow never blocks content playback.
5. Ensure Pro entitlement always suppresses ad flows where required.
6. Add/verify instrumentation for ad init/show/fail/close/reward outcomes.
7. Add or update tests for critical ad edge cases.
8. Run typecheck and tests.

## Validation Steps

- Manual free-tier ad paths:
  - pre-roll success
  - pre-roll fail fallback
  - rewarded success/fail/cancel
- Manual pro-tier path:
  - ad suppression check
- Automated:
  - `npm run typecheck`
  - `npm run test -- --runInBand`

## Completion Criteria

- No ad-related blocker crashes or deadlocks.
- Ad behavior is deterministic and policy declarations remain truthful.
