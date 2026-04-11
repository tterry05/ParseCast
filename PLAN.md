# ParseCast Story Plan

These stories are grouped by dependency so the independent UI fixes can land first and the monetization/admin work can follow once the shared balance model is in place.

| Wave | Slug | Title | Blocked By | Branch |
| --- | --- | --- | --- | --- |
| 1 | auth-entry-actions | Clarify auth entry actions | none | feature/auth-entry-actions |
| 1 | hot-this-week-search-flow | Polish Hot This Week search flow | none | feature/hot-this-week-search-flow |
| 1 | now-playing-action-rendering | Stabilize now playing action rendering | none | feature/now-playing-action-rendering |
| 1 | generation-balance-display | Expose generation balance on Create | none | feature/generation-balance-display |
| 1 | generation-processing-feedback | Improve generation processing feedback | none | feature/generation-processing-feedback |
| 1 | account-profile-surface | Replace profile UUID with account actions | none | feature/account-profile-surface |
| 1 | recurring-subscription-opt-out | Add recurring subscription opt-out | none | feature/recurring-subscription-opt-out |
| 1 | web-admin-console-fix | Fix web admin console session flow | none | feature/web-admin-console-fix |
| 2 | now-playing-overlay-dismiss-refactor | Rebuild now playing overlay dismissal | now-playing-action-rendering | feature/now-playing-overlay-dismiss-refactor |
| 2 | pro-trial-credit-cap | Add 3-day pro trial credits | generation-balance-display, recurring-subscription-opt-out | feature/pro-trial-credit-cap |
| 2 | web-admin-generation-credit-controls | Add web admin generation credit controls | generation-balance-display, web-admin-console-fix | feature/web-admin-generation-credit-controls |

Merge strategy: each story merges to `main` before the next wave is started, so downstream work can pick up the stabilized UI, entitlement, and admin surfaces without carrying WIP branches forward.
