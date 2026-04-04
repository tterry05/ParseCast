# FP-17: Implement audio deletion (Single and All)

## Metadata
- Stage: Final Phase
- Epic: Data Management
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user with many episodes, I want to be able to delete a single audio from my library or clear all downloaded audio, so that I can manage my storage space.

## Scope and Intent
Add deletion capabilities for episodes. "Delete Single" should remove an item from the user's library. "Delete All Downloads" should purge local audio files from the device.

## Implementation Contract

### Product Behavior
- Library screen: Long-press or Swipe-action on an episode card shows a "Delete" option.
- Settings screen: A "Clear All Downloads" button is added to the storage/audio section.
- Deleting an episode removes it from the `user_library` table in Supabase.
- Clearing all downloads removes all cached `.wav`/`.mp3` files from the app's local storage.

### Technical Implementation
- Add `removeFromLibrary` method to `useLibrary` hook or `ParseCastService`.
- Add `clearLocalCache` method to `audio.service.ts` or `download.service.ts` (if it exists).
- Use `expo-file-system` to purge the audio cache directory.

## Acceptance Criteria
1. Single episode deletion works and syncs with Supabase.
2. "Clear All Downloads" removes all local audio files.
