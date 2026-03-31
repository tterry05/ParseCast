# L03 - Play Store Release Pipeline and Compliance Readiness

## Objective

Prepare ParseCast for Play submission with repeatable build/release operations and complete compliance artifacts.

## Scope

In scope:

- verify Android build/release scripts and EAS profile readiness
- validate Play Console metadata checklist completeness
- validate compliance form source-of-truth alignment
- optionally harden EAS workflow docs/config references

Out of scope:

- actual legal advice
- paid user acquisition launch strategy

## Required Inputs (human-provided)

- Play Console access
- service account credentials (if automating submits)
- final listing metadata and media assets

## Implementation Steps (agent)

1. Verify `app.json` package/version configuration for Android release.
2. Verify `eas.json` production profile and submission options.
3. Validate release commands and workflow docs are accurate and current.
4. Cross-check Play checklist with actual app capabilities and SDK usage.
5. Update docs to reflect required compliance declarations and reviewer notes.
6. Run repository validation gates (typecheck/tests).

## Validation Steps

- Build command smoke:
  - `npm run eas:build:android` (or CI equivalent when authorized)
- Core quality gates:
  - `npm run typecheck`
  - `npm run test -- --runInBand`

## Completion Criteria

- Release process is documented and executable without ambiguity.
- Compliance checklist aligns with real product/runtime behavior.
