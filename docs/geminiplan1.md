# Agent 1 Plan: Player UI & Navigation Bugs

This plan is for fixing the UI and navigation bugs in the Player screen.

## Tasks:
1. **Top Bar UI:** 
   - File: `app/player.tsx` or related components in `src/features/player/`
   - Action: Remove the top-left "now playing" text and left-pointing arrow. Move the smaller bottom down-arrow and three-dots to the top left area where the text used to be.
2. **Three Dots Button:** 
   - File: `app/player.tsx`
   - Action: Ensure the three dots button does something when clicked (e.g., opens a standard action sheet or options menu).
3. **Skip Icons:** 
   - File: `app/player.tsx` or `src/features/player/components/`
   - Action: The buttons next to the play icon currently show as question marks. Update them to correctly display "+15" and "-15" (or standard forward/backward skip icons) since that is what the buttons do.
4. **Minimize Bug:** 
   - File: `app/player.tsx` and likely `app/_layout.tsx` or `app/(tabs)/_layout.tsx`
   - Action: Hitting the down arrow to minimize causes a flicker as it loads the previous screen, but the bottom tab navbar fails to reappear, forcing an app restart. Fix the routing/modal state so the player minimizes cleanly and the tab bar restores correctly.
