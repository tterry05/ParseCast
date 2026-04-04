# ParseCast Current State Summary

## Baseline

This is the authoritative current-state baseline for the repo and the sibling ParseCastWeb admin site.
Use this doc when you need the shipped state; treat older specs, backlog docs, and historical feature notes as non-authoritative unless they explicitly point back here.

## Mobile app: shipped today

- Expo Router app with Home, Create, Library, Settings, Account, Player, Paywall, and legal routes.
- Hot Stories home feed with refresh, filtering, likes, and playback entry points.
- Generation flow for Reddit URLs with narration and podcast modes.
- Full-screen player with queue, playback controls, and Expo Audio playback.
- Library for saved episodes.
- Account/auth flow with captcha and session bootstrap.
- Monetization plumbing for RevenueCat, AdMob, entitlement checks, rewarded grants, and preroll decisions.
- Settings for generation voice selection and playback preferences.

## Mobile app: retired or no longer current

- The old mobile admin surface is removed.
- The old downloads/playlists feature cluster is removed from the shipped app.
- Search/submit story service plumbing is no longer part of the current mobile deploy surface.
- `admin.service.ts` was dead code and has been removed.

## Web admin: current source of truth

ParseCastWeb is the operational admin console.

- Role-gated admin sign-in with a server-verified session cookie.
- App controls for hot stories visibility, account entry points, diagnostics, and banner messaging.
- Generation policy controls for quota, cache behavior, voice policy, and safety rules.
- Emergency generation lockout and audit/snapshot visibility.

## Backend baseline

Current backend state is centered on:

- `profiles`
- `episodes`
- `episode_likes`
- `user_library`
- `generation_events`
- `generation_character_quota_ledger`
- `rewarded_ad_grants`
- `remote_config`
- curation tables for hot stories
- retired downloads/playlists/search-intake tables removed from active schema
- admin allowlist/lockdown/audit tables
- `device_trials`
- `generation_jobs`

Current edge surface is focused on generation, entitlement, monetization, admin config, playback, and diagnostics. The old search/submit edge functions are no longer part of the current deploy set.

## MVP gaps

The shipped baseline is effectively the MVP. Remaining work is release hygiene rather than new user-facing scope:

- keep historical docs out of the way of current-state guidance
- validate the shipped flow set after cleanup

## Current status guidance

| Area                    | Status                                                                      |
| ----------------------- | --------------------------------------------------------------------------- |
| Mobile app              | Shipped baseline with generation, playback, library, auth, and monetization |
| Web admin               | Current operational admin surface                                           |
| Retired mobile features | Downloads/playlists and old admin/search plumbing removed                   |
| Historical roadmap docs | Archived / non-authoritative                                                |
| Release work            | Cleanup and validation only                                                 |

For the short release checklist, see `docs/MVP_GAPS.md`.
