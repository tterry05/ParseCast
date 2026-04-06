# FP-21: Restore Playlist functionality (Premium only)

## Metadata
- Stage: Final Phase
- Epic: Feature Restoration
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a Premium user, I want to create and manage playlists of episodes, so that I can organize my listening experience.

## Scope and Intent
Restore the recently deleted Playlist functionality. This includes database tables, RLS policies, the `PlaylistService`, and UI integration in the Library screen. This feature is strictly for Premium (Pro) users.

## Implementation Contract

### Product Behavior
- Users can create new playlists with a name and description.
- Users can add/remove episodes to/from playlists.
- Library screen shows a "Playlists" tab alongside "Episodes".
- Non-premium users are prompted to upgrade when trying to create a playlist.

### Technical Implementation
- **Database Restoration:**
  - Re-run/Restore migrations for `public.playlists` and `public.playlist_items`.
  - Restore RLS policies for `select`, `insert`, `update`, and `delete`.
- **Service Restoration:**
  - Restore `src/services/downloads/playlist.service.ts` from git history (commit `4a3fba177e66be00e01be66d136047fb64686cb4`).
  - Restore related types in `src/types/downloads.ts`.
- **UI Integration:**
  - Add "Add to Playlist" option to episode cards.
  - Implement the Playlists list view in `app/(tabs)/library.tsx`.

## Acceptance Criteria
1. `playlists` and `playlist_items` tables are restored with proper RLS.
2. Users can create, update, and delete playlists.
3. Episodes can be added/removed and the order is preserved.
4. UI entry points are functional and gated by Premium status.
