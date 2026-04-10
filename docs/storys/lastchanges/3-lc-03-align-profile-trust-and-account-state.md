# LC-03: Redesign ParseCastWeb admin screen UI for clarity

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Screen UX Refresh
- Priority: 2
- Story Type: Feature
- Status: Done
- Depends On: LC-02

## User Story

As an admin user, I want a clean and understandable admin screen so that I can safely manage only supported controls without guessing what settings do.

## Scope

Use frontend-design patterns to rebuild the admin UI in `projects/parsecastweb` with grouped sections, clear labels, inline help text, and explicit save feedback. Remove confusing controls from the surface and show only refined contract fields from LC-02. Preserve strong typing for payload parsing and form state.

## Intended Files

- `projects/parsecastweb/src/app/admin/page.tsx`
- `projects/parsecastweb/src/components/admin/*.tsx`
- `projects/parsecastweb/src/lib/admin-dashboard.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] UI renders only approved controls; removed keys never appear in form inputs.
- [x] Save flow surfaces success/error states with actionable copy.
- [x] `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\safety-rules-lib.test.ts`

## Implementation Plan (LC-03)

1. Audit current `projects/parsecastweb` admin surfaces and confirm intended UI files (`src/app/admin/page.tsx`, `src/components/admin/*.tsx`) are currently absent, then scaffold them with a typed admin route composition.
2. Refactor `src/lib/admin-dashboard.ts` to remove `any`-based parsing paths and introduce strongly typed snapshot parsing plus an explicit LC-02-approved control contract for form rendering and save payload generation.
3. Define a typed control metadata model (key, section, label, help copy, input type) that includes only approved LC-02 keys and powers grouped UI sections.
4. Implement reusable admin UI components under `src/components/admin` for section layout, typed control fields, and save-state banners (idle/saving/success/error) with actionable messaging.
5. Build `src/app/admin/page.tsx` around the typed control metadata so the screen renders grouped controls with inline help and per-control save actions while excluding removed/deprecated keys.
6. Validate behavior with the required Jest checkpoint and then update this story plus `docs/storys/lastchanges/mastercontrol.md` with implementation and validation evidence.

## Implementation Notes

- Reviewed intended files first. Confirmed `projects/parsecastweb/src/app/admin/page.tsx` and `projects/parsecastweb/src/components/admin/*.tsx` did not exist yet, then scaffolded them for LC-03.
- Rebuilt `projects/parsecastweb/src/lib/admin-dashboard.ts` with strict, `unknown`-based parsing and a typed admin form contract:
  - added `APPROVED_ADMIN_CONTROL_KEYS` for the LC-02-approved surface
  - introduced typed control metadata (`ADMIN_CONTROL_DEFINITIONS`, `ADMIN_CONTROL_SECTIONS`) for grouped UI rendering
  - added typed helpers for form-state construction, save payloads, and save-response parsing.
- Added new admin UI route and components:
  - `projects/parsecastweb/src/app/admin/page.tsx`
  - `projects/parsecastweb/src/components/admin/AdminDashboardPageClient.tsx`
  - `projects/parsecastweb/src/components/admin/AdminSectionCard.tsx`
  - `projects/parsecastweb/src/components/admin/AdminControlRow.tsx`
  - `projects/parsecastweb/src/components/admin/AdminSaveFeedback.tsx`
- UI now renders only the approved LC-02 controls via metadata mapping, with grouped sections, clear labels, inline help, and explicit per-control save feedback (`saving/success/error`) containing actionable copy.

## Validation Evidence

- Approved-control surface check: `AdminDashboardPageClient` renders controls exclusively from `ADMIN_CONTROL_DEFINITIONS` and `APPROVED_ADMIN_CONTROL_KEYS`, so removed/deprecated keys are hidden from inputs by construction ✅
- Save feedback check: save handler now emits explicit `saving`, `success`, and `error` states per control using `AdminSaveFeedback`, including recovery guidance for failure scenarios ✅
- `npx tsc --noEmit --skipLibCheck --jsx react-jsx --moduleResolution bundler --target ES2022 --lib 'ES2022,DOM' --types react projects\parsecastweb\src\app\admin\page.tsx projects\parsecastweb\src\components\admin\AdminDashboardPageClient.tsx projects\parsecastweb\src\components\admin\AdminSectionCard.tsx projects\parsecastweb\src\components\admin\AdminControlRow.tsx projects\parsecastweb\src\components\admin\AdminSaveFeedback.tsx projects\parsecastweb\src\lib\admin-dashboard.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\safety-rules-lib.test.ts` ✅
- `npm run --silent typecheck` ✅

