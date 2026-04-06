# FP-22: Restore Offline Downloads functionality (Premium only)

## Metadata
- Stage: Final Phase
- Epic: Feature Restoration
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a Premium user, I want to download episodes for offline listening, so that I can enjoy content without an internet connection.

## Scope and Intent
Restore the recently deleted Offline Downloads functionality. This includes database tables, RLS policies, the `DownloadService`, and the `can_download_episode` RPC. This feature is strictly for Premium (Pro) users.

## Implementation Contract

### Product Behavior
- Premium users can tap "Download" on an episode to save it locally.
- Download progress is shown in the UI.
- Downloaded episodes can be played without network connectivity.
- Library screen shows a "Downloads" section or filter.
- Storage quota is enforced for Premium users.

### Technical Implementation
- **Database Restoration:**
  - Re-run/Restore migrations for `public.downloaded_episodes`.
  - Restore `can_download_episode` RPC in Supabase.
  - Restore `total_downloads_bytes` and `download_quota_bytes` columns to `public.profiles`.
- **Service Restoration:**
  - Restore `src/services/downloads/download.service.ts` from git history (commit `4a3fba177e66be00e01be66d136047fb64686cb4`).
  - Restore related types in `src/types/downloads.ts`.
- **UI Integration:**
  - Add "Download" button to episode cards.
  - Implement download progress indicator.
  - Add "Downloads" view in `app/(tabs)/library.tsx`.

## Acceptance Criteria
1. `downloaded_episodes` table and `can_download_episode` RPC are restored.
2. `DownloadService` correctly manages local files using `expo-file-system`.
3. Premium users can successfully download and play episodes offline.
4. Storage quota is tracked and enforced.
