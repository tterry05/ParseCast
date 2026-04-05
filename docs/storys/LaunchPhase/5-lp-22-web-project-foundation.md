# LP-22: Web Project Foundation

## Metadata
- Stage: Launch Phase
- Epic: Post-Mobile Readiness
- Priority: 5
- Story Type: Launch Execution
- Status: Done
- Depends On: all mobile stories

## User Story
As a launch operator, I want a dedicated ParseCast web project foundation so legal, support, and app-ads endpoints are publicly available for store review and go-live operations.

## Scope
- Scaffold a dedicated web project at `projects/parsecastweb` with strict TypeScript and production build scripts.
- Provide public pages for `/privacy`, `/terms`, and `/support`.
- Serve a root `app-ads.txt` surface for AdMob verification.
- Keep policy text aligned with canonical legal markdown in `docs/legal`.

## Acceptance Criteria
- [x] `projects/parsecastweb` exists with installable dependencies and working dev/build/typecheck scripts.
- [x] Privacy, Terms, and Support routes are available as public pages.
- [x] `app-ads.txt` is hosted from the website root path.
- [x] Project setup and environment requirements are documented for handoff.

## Live Session Logs
- Added a Next.js + strict TypeScript ParseCastWeb foundation in `projects/parsecastweb` with route scaffolding and shared layout.
- Implemented legal policy route rendering using canonical markdown sources from `docs/legal/privacy-policy.md` and `docs/legal/terms-and-conditions.md`.
- Added `/support` and `/app-ads.txt` endpoints and documented environment + deployment setup in `projects/parsecastweb/README.md`.
- Validated root app typecheck and ParseCastWeb typecheck/build flows after implementation.
