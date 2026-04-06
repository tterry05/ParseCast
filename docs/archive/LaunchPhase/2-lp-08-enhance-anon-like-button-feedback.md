# LP-08: Enhance Anonymous Like Button Feedback

## Metadata
- Stage: Launch Phase
- Epic: UI/UX Polish
- Priority: 2
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As an anonymous user, I want it to be clear that liking is a feature reserved for signed-in users, so I am not confused when my like does not count.

## Scope
- Update the Like button for anonymous users to provide immediate feedback that an account is required.
- Consider adding a small toast or inline message explaining the requirement when an anon user attempts to like.

## Acceptance Criteria
- [x] Like button provides clear visual feedback to anonymous users that they cannot like yet.
- [x] Anonymous users are prompted to sign up when attempting to like.

## Live Session Logs
- Updated Hot Stories anon Like CTA to display "Sign in to like" with warning-emphasis styling and kept sign-in prompt routing on tap.
- Added focused regression coverage in `test/src/app/anon-like-button-feedback.test.tsx` for anon like label + prompt routing.
