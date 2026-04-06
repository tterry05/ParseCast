# FP-20: Improve player button tap targets

## Metadata
- Stage: Final Phase
- Epic: UI/UX Polishing
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user, I want the player and library buttons to be easier to press, so that I can control playback reliably even when moving.

## Scope and Intent
Improve the hit targets and responsiveness of core buttons in the Player and Library screens.

## Implementation Contract

### Product Behavior
- Player screen: Back button and Play button have larger hit slops.
- Library screen: Play icons on episode cards are larger and more responsive.

### Technical Implementation
- Use `hitSlop` prop in React Native `Pressable`/`TouchableOpacity` components.
- Increase padding/size of the button containers in `app/player.tsx` and `app/(tabs)/library.tsx`.

## Acceptance Criteria
1. Buttons are demonstrably easier to tap.
2. Visual layout remains aesthetic and aligned.
