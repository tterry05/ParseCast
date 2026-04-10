# LC-19: Run Android Mobile MCP integration sweep across all stories

## Metadata

- Stage: LastChanges Phase
- Epic: Release Validation
- Priority: 4
- Story Type: Bug
- Status: Done
- Depends On: LC-07, LC-08, LC-09, LC-10, LC-11, LC-17, LC-18

## User Story

As release lead, I want Android-only Mobile MCP integration coverage for every story so that regressions are caught and resolved before release.

## Scope

Execute integration tests using Mobile MCP for every LastChanges story on Android. Fill one report per story using the required template. For failing stories, update the original story with failure details, implement fixes, and rerun until passing evidence is recorded.

## Intended Files

- `docs/storys/lastchanges/integration-report-template.md`
- `docs/storys/lastchanges/mastercontrol.md`
- `docs/storys/lastchanges/*.md`
- `app/**`
- `src/**`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Every story has an Android Mobile MCP integration report.
- [x] Every failed story includes a rework entry on the original story plus passing retest evidence.
- [x] `npm run --silent typecheck`
- [x] `npm run --silent test:smoke`

## Pre-Sweep Mobile-Core Follow-up Gate (Completed)

- ✅ `lc17-fu-07` Rationalize create-screen dead helpers/state
- ✅ `lc17-fu-08` Rationalize library/download service interfaces/hooks
- ✅ `lc17-fu-09` Normalize bootstrap/account toggle and entitlement fallback behavior
- ✅ `lc17-fu-10` Clean player watchdog and seek state transitions

### Evidence

- `npx jest --runInBand --runTestsByPath test\src\app\create-mode-switching.test.tsx test\src\app\account.settings-shortcut.test.tsx test\src\features\bootstrap\hooks\useBootstrap.test.ts test\src\features\player\usePlayer.skip-15s-timeline.test.ts test\src\features\library\useLibrary.test.ts test\src\features\player\usePlayer.loading-reliability.test.ts` ✅
- `npm run --silent typecheck` ✅
- `npm test -- --runInBand --watchAll=false` ✅
- `npm run --silent test:smoke` ✅

### LC17-FU-09 / LC17-FU-10 closure evidence refresh

- ✅ FU-09: Expanded account entitlement fallback regression coverage for `owner` role when entitlement payload is `unknown`.
- ✅ FU-09: Tightened bootstrap toggle hydration test to assert full normalized toggle object (prevents key drift between parse and store hydration).
- ✅ FU-10: Fixed queued-playback toggle messaging so second tap during loading now reports cancellation instead of stale "will auto-start" copy.
- ✅ FU-10: Added regression test that reproduces queued intent cancel flow while player is still loading.

Validation rerun:

- `npx jest --runInBand --runTestsByPath test\src\features\bootstrap\hooks\useBootstrap.test.ts test\src\app\account.settings-shortcut.test.tsx test\src\features\player\usePlayer.skip-15s-timeline.test.ts test\src\features\player\usePlayer.loading-reliability.test.ts` ✅ (`Test Suites: 4 passed`, `Tests: 16 passed`)
- `npm run --silent typecheck` ✅

### Follow-up Closure Evidence (FU-07/FU-08 refresh)

- `app/(tabs)/create.tsx`
  - Removed stale request-key helper function and inlined key composition inside the submit callback to keep behavior while shrinking dead helper surface.
- `src/services/library.service.ts`
  - Replaced ad-hoc inline `{ episode_id: string }` query shape with `Pick<UserLibraryRow, "episode_id">` to align library service signatures with shared database row contracts.
- `src/features/library/hooks/useSaveToLibrary.ts`
  - Demoted `SaveToLibraryState` to internal scope because it is not consumed outside the hook module.
- `test/src/features/library/useLibrary.test.ts`
  - Added anonymous-session regression coverage confirming `refresh()` clears stale state and skips remote service calls.
- Validation:
  - `npx jest --runInBand --runTestsByPath test\src\app\create-mode-switching.test.tsx test\src\features\library\useLibrary.test.ts` ✅
  - `npm run --silent typecheck` ✅

## Android Mobile MCP Sweep Closure Evidence

- Per-story Android integration reports generated:
  - `docs/storys/lastchanges/reports/lc-01-android-integration-report.md` through `docs/storys/lastchanges/reports/lc-18-android-integration-report.md`
- LC-19 closure report:
  - `docs/storys/lastchanges/reports/lc-19-android-sweep-closure-summary.md`
- Deterministic Mobile MCP evidence captured:
  - `docs/storys/lastchanges/reports/evidence/android-home-release-launch.png`
  - `docs/storys/lastchanges/reports/evidence/android-create-screen.png`
  - `docs/storys/lastchanges/reports/evidence/android-library-empty-state.png`
  - `docs/storys/lastchanges/reports/evidence/android-home-signin-cta-target.png`
  - `docs/storys/lastchanges/reports/evidence/android-library-open-account-cta-target.png`
  - `docs/storys/lastchanges/reports/evidence/android-settings-screen.png`
  - `docs/storys/lastchanges/reports/evidence/android-banner-dismissed.png`
- CTA regression checks (blocking gate) passed:
  - Home `SIGN IN` -> Account
  - Library `OPEN ACCOUNT` -> Account

