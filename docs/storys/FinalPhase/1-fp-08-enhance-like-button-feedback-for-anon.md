# FP-08: Enhance Like button feedback for anon users

## Metadata
- Stage: Final Phase
- Epic: UI/UX Bugfixes
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As an anonymous user, I want to clearly understand that I need to sign up to like stories, so that I'm not confused when the like button doesn't work.

## Scope and Intent
Improve the "Like" button interaction on episode cards and the player for anonymous users. Instead of doing nothing or failing silently, it should prompt the user to sign up.

## Implementation Contract

### Product Behavior
- When an anonymous user taps the "Like" button, a clear "Sign in to like stories" prompt (Alert or Modal) is shown.
- The prompt includes a direct link to the Account screen.

### Technical Implementation
- Update `LikeButton` component or wherever the like action is handled.
- Use `isAnonymous` from `useUserStore`.
- Implement `Alert.alert` or use the existing `AuthGate` logic if applicable.

## Acceptance Criteria
1. Tapping Like as anon shows a "Sign In" prompt.
2. User can navigate to the Account screen directly from the prompt.
