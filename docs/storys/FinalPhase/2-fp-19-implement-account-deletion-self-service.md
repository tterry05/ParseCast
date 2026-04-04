# FP-19: Implement account deletion self-service

## Metadata
- Stage: Final Phase
- Epic: Trust & Safety
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a privacy-conscious user, I want a way to delete my account within the app, so that I can control my data and satisfy app store requirements.

## Scope and Intent
Add a "Delete Account" button to the Account screen. This should be a self-service flow that purges the user's profile and data from Supabase.

## Implementation Contract

### Product Behavior
- Account screen: A "Delete Account" button is added at the bottom.
- Tapping it shows a confirmation dialog with a clear warning about data loss.
- Upon confirmation, the account is deleted and the user is signed out.

### Technical Implementation
- Implement `deleteAccount` in `ParseCastService`.
- Use `supabase.auth.admin.deleteUser` (if using service role in an edge function) or let the user delete their own profile which triggers a DB cascade/webhook.
- Best practice: Redirect to a "Sorry to see you go" feedback modal before final destruction.

## Acceptance Criteria
1. Account deletion flow is functional.
2. User's data (profile, library) is removed from the database.
