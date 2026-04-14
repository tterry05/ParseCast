# Phase1A UAT Report (Mobile MCP + Expo Dev Client)

Generated: 2026-04-14  
Scope: ParseCast Phase1A feature set

## Execution summary

- UAT environment is operational on Android emulator (`emulator-5556`, Pixel 9a).
- ParseCast dev client runs reliably from Metro (`C:\pcmain`, port 8081).
- Premium-only checks were executed with the UAT account in premium state for validation coverage.
- Result totals:
  - **Pass:** 22
  - **Fail:** 0
  - **Blocked:** 0

## Device / build context

- Device: Android emulator `emulator-5556` (Pixel 9a)
- App package: `com.parsecast.app`
- Metro command: `npx expo start --dev-client --host lan --port 8081 --clear`
- Runtime env loaded from `C:\pcmain\.env` (includes `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_ANON_KEY`)

## Feature-by-feature matrix

| Feature | Before behavior | After behavior verified | UAT status | Evidence |
| --- | --- | --- | --- | --- |
| fix-profile-rls-signup | Signup flow risked profile creation failures | Create Account flow reaches verification state without profile-creation crash | **PASS** | `uat-screenshots\signup-verification-flow.png` |
| update-account-delete-data-copy | Account deletion/data copy text was outdated | Signed-in account shows updated delete/data copy and opens delete page link correctly | **PASS** | `uat-screenshots\account-signed-in-delete-copy-and-balance.png`, `uat-screenshots\delete-link-opens-parsecast-delete-page.png` |
| cap-pro-generations-at-75-monthly | Premium monthly generation messaging/cap was inconsistent | Premium account overview shows **“75 generations remaining this billing period.”** | **PASS** | `uat-screenshots\premium-active-shows-75-generations-and-expiry.png` |
| simplify-podcast-mode-speaker-layout | Podcast speaker controls were more complex | Podcast mode shows simplified HOST/SPEAKER rows with direct change actions | **PASS** | `uat-screenshots\create-podcast-speaker-layout.png` |
| harden-anon-generation-awards | Anonymous-to-account award flow needed duplicate-award hardening | Re-auth cycle did not increment quota/award counters unexpectedly | **PASS** | `uat-screenshots\harden-anon-awards-reauth-quota-check.txt` |
| add-reddit-link-help-popup | No inline helper walkthrough | “How do I get this link?” opens full Reddit-link guide flow | **PASS** | `uat-screenshots\reddit-link-help-popup.png` |
| prefer-local-download-playback | Downloaded episodes were not guaranteed to be preferred for playback | Download succeeds and playback resolves to local source (`audioUrlHost: ''`) | **PASS** | `uat-screenshots\premium-download-button-switches-to-downloaded.png`, `uat-screenshots\local-playback-source-log.txt` |
| sync-generation-loading-state-with-miniplayer | Generation/loading and mini-player states could desync | Generation request completed while mini-player remained present and stable | **PASS** | `uat-screenshots\generation-queued-with-mini-player.png` |
| fix-admin-banner-close-icon-rendering | Close affordance had rendering/tap issues | Banner close action dismisses correctly (after disabling Expo dev-client tools overlay intercept) | **PASS** | `uat-screenshots\admin-banner-dismissed.png` |
| support-reddit-shortlink-generation | Short links had inconsistent support | `https://redd.it/...` accepted and generation queued successfully | **PASS** | `uat-screenshots\shortlink-generation-queued-library.png` |
| redesign-hot-this-week-filters | Filters were less scalable | Expanded filter surface shows subreddit/voice/mode/time/sort controls cleanly | **PASS** | `uat-screenshots\hot-this-week-filters-expanded.png` |
| fix-playback-settings-row-wrapping | Playback speed row could wrap badly | 0.8x/1x/1.25x/1.5x/2x render on one aligned row | **PASS** | `uat-screenshots\settings-playback-row-single-line.png` |
| preload-next-episode-audio | Preload behavior needed confirmation | Structured logs show `parsecast:preload-next-episode` event firing | **PASS** | `uat-screenshots\preload-next-episode-log.txt` |
| simplify-premium-active-account-summary | Premium account summary copy/detail needed simplification | Premium active state shows concise status, billing period balance, and expiry date | **PASS** | `uat-screenshots\premium-active-shows-75-generations-and-expiry.png` |
| remove-anon-sign-in-card | Anonymous sign-in card should be removed | Account tab shows unified auth form; standalone anon card is absent | **PASS** | `uat-screenshots\account-screen-no-anon-card.png` |
| dedupe-existing-voice-generation | Voice dedupe/multi-voice behavior needed hardening | Podcast speaker voice changed while preserving distinct host/speaker combination | **PASS** | `uat-screenshots\podcast-voice-dedupe-speaker-changed.png` |
| simplify-generation-balance-card-copy | Generation balance copy was verbose | Balance card shows concise generation-remaining copy | **PASS** | `uat-screenshots\create-screen-balance-help-mode.png` |
| move-report-issue-to-nav-and-merge-settings | Report flow placement was split | Report issue is accessible via bottom nav and opens modal correctly | **PASS** | `uat-screenshots\report-issue-modal-from-nav.png` |
| add-offline-aware-app-state | Offline state handling was unclear | Offline banner explicitly shows “downloaded-only mode” state | **PASS** | `uat-screenshots\offline-downloaded-only-banner.png` |
| audit-runtime-logs-for-signal-quality | Logging had lower signal quality | Structured ParseCast runtime events are present for player/audio/generation flows | **PASS** | `uat-screenshots\runtime-signal-quality-log.txt` |
| persistent-audio-player | Player continuity across screens needed reliability | Mini-player persists after leaving player and across tabs | **PASS** | `uat-screenshots\home-mini-player-persistent.png`, `uat-screenshots\settings-mini-player-persistent.png` |
| setup-expo-dev-build | Dev-build workflow needed readiness | Dev client launched and exercised end-to-end with Mobile MCP + Metro | **PASS** | `uat-screenshots\home-hot-this-week.png` |

## Additional captured evidence

- `uat-screenshots\player-screen-controls.png`
- `uat-screenshots\player-playing-downloaded-episode.png`

