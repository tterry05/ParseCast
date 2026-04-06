Please act as an autonomous expert to fix the remaining react-doctor warnings in this project. The goal is a perfect 100/100 score.

Task 1: Fix `3 setState calls in a single useEffect` in `app/player.tsx` and `src/components/ui/MiniPlayer.tsx`.
- In `app/player.tsx` line 77, the `loadIcon` async function contains three `setIconUrl(...)` calls. Refactor this to determine the `nextIconUrl` first, and then call `setIconUrl(nextIconUrl)` exactly once at the end of the `if (isMounted)` block.
- Apply the exact same fix to `src/components/ui/MiniPlayer.tsx` if it wasn't already fixed. (Wait, I may have already changed it but ensure it only has ONE `setState` call textually inside the `useEffect`).

Task 2: Replace `@expo/vector-icons` with `expo-symbols` in `app/player.tsx`.
- Replace the `Ionicons` import and component usage with `SymbolView` from `expo-symbols`.
- Remove the `useEffect` that calls `Ionicons.loadFont()`.
- Map the icons to SF Symbols: `chevron-down` -> `chevron.down`, `bookmark` -> `bookmark.fill`, `download` -> `arrow.down.circle`, `play-skip-back` -> `backward.end.fill`, `play-back` -> `gobackward.15`, `play` -> `play.fill`, `pause` -> `pause.fill`, `play-forward` -> `goforward.15`, `play-skip-forward` -> `forward.end.fill`. Be sure to use `tintColor` instead of `color` for `SymbolView`.

Task 3: Refactor State in `app/(tabs)/index.tsx`.
- The `HotStoriesScreen` has 5 separate `useState` calls (`filters`, `searchQueryDraft`, `searchSubredditDraft`, `isApplyingSearch`, `filtersExpanded`).
- Consolidate all of these into a single `useReducer` hook.
- This will fix both the "5 useState calls" warning AND the "3 setState calls in a single useEffect" warning (since the `setTimeout` block will now only need a single `dispatch` call).

Task 4: Component Length Warning in `app/(tabs)/settings.tsx`.
- The `SettingsScreen` component is ~576 lines long.
- Extract logical sections of the UI (e.g., the User Profile Header, Auth/Anonymous CTA card, the list of Action Items/Toggles, Developer section) into smaller, focused React components defined either at the bottom of the file or in separate files.
- Aim to get the main `SettingsScreen` component function under 300 lines to satisfy `react-doctor`.

After completing the tasks, run `npx -y react-doctor@latest . --verbose --diff` to verify the fixes until there are no warnings remaining.