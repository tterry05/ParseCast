# Agent 2 Plan: Navigation, Homepage & Settings Refactor

This plan focuses on reorganizing the main tabs, homepage layout, and settings screen.

## Tasks:
1. **Tab Layout & Homepage:** 
   - File: `app/(tabs)/index.tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/hot-stories.tsx`
   - Action: Make the home screen (`index.tsx`) directly render the hot stories view. Move the "generate" functionality to a new or different tab.
2. **Search Refactor:** 
   - File: `app/(tabs)/index.tsx` (and related search components)
   - Action: Remove search from the homepage and remove all Reddit search integration code. Make search apply to hot stories: use the same filters as the hot stories page, select default filters, and redirect the user there upon searching.
3. **Settings Screen Refactor:** 
   - File: `app/(tabs)/settings.tsx`
   - Action: Remove the "Account" button and "Membership" sections. Only keep Trust, Legal, and Voice settings for generation.
4. **Playback Settings:** 
   - File: `app/(tabs)/settings.tsx`
   - Action: Move the global "Playback settings" into this newly consolidated Settings screen.
