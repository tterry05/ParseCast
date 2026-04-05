# LP-18: Redesign Generation Schema and Queue

## Metadata

- Stage: Launch Phase
- Epic: Episode Generation Redesign
- Priority: 4
- Story Type: Launch Execution
- Status: Ready
- Depends On: 1-lp-01..1-lp-04

## User Story

As a user, I want a robust and transparent episode generation process that allows me to see my in-progress generations in my library.

## Scope

- Redesign the generation process to be queue-based.
- Update the `episodes` table or create a `generation_jobs` table to track an "in-progress" state for new generations.
- Ensure the client can see these pending episodes in the user's library.
- The goal of this is to consolidate our schema around generations and episodes.

## Acceptance Criteria

- [ ] New generation requests create a record in a "pending/in-progress" state.
- [ ] User library displays pending generations to the user.

## Live Session Logs

- (Pending)
