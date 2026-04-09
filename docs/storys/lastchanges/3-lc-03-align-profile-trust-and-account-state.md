# LC-03: Redesign ParseCastWeb admin screen UI for clarity

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Screen UX Refresh
- Priority: 2
- Story Type: Feature
- Status: In Progress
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

- [ ] UI renders only approved controls; removed keys never appear in form inputs.
- [ ] Save flow surfaces success/error states with actionable copy.
- [ ] `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\safety-rules-lib.test.ts`

