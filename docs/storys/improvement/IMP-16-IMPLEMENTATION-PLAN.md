# IMP-16 Implementation Plan

## Overview
Fix the multi-audio playback bug, navbar overlap, modal transitions, and add premium action buttons to the Now Playing screen.

## Root Causes Identified

### 1. Multi-Audio Bug (Both Previous & Next Playing)
**Root Cause:** When `skipNext()` is called in the player, the Redux store action calls `setCurrentEpisode()` which triggers the episode loading effect in `usePlayer.ts`. However, the `clearPlayer()` function in the effect (line 431) properly unloads the old audio before loading the new one. The bug likely occurs when:
- Skip button is pressed while the **transition is in flight**
- The effect cleanup runs but doesn't fully stop the old player before the new player starts
- Race condition between audio disposal and new audio creation

**Fix Location:** `src/features/player/hooks/usePlayer.ts` - Ensure robust cleanup with proper awaits and state management during episode transitions.

### 2. Navbar Overlap in Now Playing
**Root Cause:** The player modal (`app/player.tsx`) doesn't respect safe area insets correctly relative to the scrollable content. The navbar (49px height) is positioned absolutely and can overlap with the footer controls when using back button to dismiss the modal.

**Fix Location:** 
- `app/player.tsx` - Adjust ScrollView padding to account for both safe area insets and potential navbar overlap
- Modal presentation is already set to "modal" with "slide_from_bottom" animation (correct)

### 3. Transition "Page Flicker"
**Root Cause:** The modal stack configuration with `presentation: "modal"` and `animation: "slide_from_bottom"` is correctly set up. The flicker likely occurs due to:
- State being reset when dismissing the player without preserving playback position
- The `sharedPlaybackSnapshot` mechanism (line 48, 385-386, 541-545) should preserve position across navigation

**Fix Location:** `src/features/player/hooks/usePlayer.ts` and `app/player.tsx` - Ensure snapshot capture and restoration work smoothly

### 4. Missing Premium Action Buttons
**Root Cause:** The Now Playing screen doesn't have Download and Playlist buttons implemented.

**Fix Location:** `app/player.tsx` - Add conditional buttons that check:
- Auth status via `useUserStore`
- Premium tier via `useUserStore.monetization.planTier`
- Show/hide based on criteria

## Implementation Steps

### Step 1: Fix Multi-Audio Bug
**File:** `src/features/player/hooks/usePlayer.ts`

Actions:
- [ ] Ensure `clearPlayer()` is called synchronously before creating new player (already correct at line 431)
- [ ] Add abort/cancellation token to prevent race conditions in episode loading
- [ ] Add detailed logging for skip events to track concurrent playback
- [ ] Test: Play episode → press skip next → verify only new episode plays

**Verification Test:** 
```
test: "No concurrent audio playback on skip"
- Set current episode to E1
- Press skipNext → loads E2
- Assert E1 stops cleanly before E2 starts
```

### Step 2: Fix Navbar Overlap
**File:** `app/player.tsx`

Actions:
- [ ] Review ScrollView padding (line 114): `paddingBottom: insets.bottom + spacing.xxxl`
- [ ] Adjust paddingBottom to be: `insets.bottom + spacing.xxxl + MINI_PLAYER_HEIGHT`
- [ ] Add comment explaining navbar overlap handling
- [ ] Test: Navigate to player, then use back button, verify no overlap

**Verification Test:**
```
test: "No navbar overlap when dismissing player"
- Open player
- Press back button
- Assert bottom navbar is fully visible, no player footer overlay
```

### Step 3: Fix Transition Flicker
**File:** `src/features/player/hooks/usePlayer.ts` and `app/player.tsx`

Actions:
- [ ] Verify `sharedPlaybackSnapshot` mechanism is working (lines 385-386, 541-545)
- [ ] Ensure `handlePlayerExit()` is called before dismiss (already in cleanup effect at line 842-846)
- [ ] Add transition timing logs to identify flicker source
- [ ] Test: Play episode → dismiss player → reopen → verify playback resumes at same position

**Verification Test:**
```
test: "Smooth playback resumption after dismiss"
- Play episode at 30s into the track
- Press back button to dismiss player
- Reopen player (click mini player)
- Assert playback resumes at ~30s without flicker
```

### Step 4: Add Premium Action Buttons
**File:** `app/player.tsx`

Actions:
- [ ] Import `useUserStore` hook
- [ ] Create new "Actions" section below progress bar
- [ ] Add "Download" button:
  - Show only if: `monetization.planTier === "pro"`
  - Disabled state styling
  - OnPress handler (implementation TBD - may need service method)
- [ ] Add "Save to Playlist" button:
  - Show only if: `!isAnonymous` (auth required)
  - OnPress handler (implementation TBD - may need service method)
- [ ] Both buttons conditional on auth + tier
- [ ] Test: Anonymous user → see neither button
- [ ] Test: Free user → see only Playlist button
- [ ] Test: Pro user → see both buttons

**Verification Test:**
```
test: "Action buttons visibility based on tier"
- Anonymous user: no buttons visible
- Free auth user: only "Save to Playlist" visible
- Pro user: both "Download" and "Save to Playlist" visible
```

## Edge Cases & Tests to Add

1. **Rapid Skip Presses**
   - Press skipNext 3x rapidly
   - Assert only the last episode plays
   - No memory leaks or lingering audio objects

2. **Skip While Loading**
   - Start playing episode
   - Press skip while audio is still loading
   - Assert new episode loads cleanly
   - Old loading is cancelled

3. **Skip at End of Queue**
   - Play last episode, press skipNext
   - Assert wraps to first episode (already correct in audioSlice.ts line 103)

4. **Player Dismiss During Skip**
   - Trigger skip, immediately press back button
   - Assert smooth transition with no audio remnants

5. **Landscape Orientation**
   - Open player in landscape
   - Verify no navbar overlap
   - Verify footer controls visible

## Files Modified

1. `src/features/player/hooks/usePlayer.ts` - Multi-audio bug, transition flicker
2. `app/player.tsx` - Navbar overlap, action buttons, transition handling
3. `docs/storys/improvement/4-imp-16-player-engine-navigation-fixes.md` - Story completion
4. `docs/storys/improvement/mastercontrol.md` - Live session logs update

## Acceptance Criteria Check

- [ ] ✅ No multiple episodes play simultaneously when skipping/playing next
- [ ] ✅ No visual overlap or flickering during navigation back from the player
- [ ] ✅ UI is smooth and responsive on the Now Playing screen
- [ ] ✅ Action buttons are correctly hidden/visible based on user tier and auth
