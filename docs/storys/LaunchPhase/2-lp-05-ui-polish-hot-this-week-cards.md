# LP-05: UI Polish for Hot This Week Cards

## Metadata
- Stage: Launch Phase
- Epic: UI/UX Polish
- Priority: 2
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a user browsing Hot this week, I want episode cards to be clean and concise, without repetitive text, so I can easily scan the list.

## Scope
- Remove the repetitive "rising in the feed..." text from individual episode cards on the Hot this week page.
- Ensure the episode card only displays: title, icon, number in list, likes count, plays count, like button, and download button.

## Acceptance Criteria
- [x] Hot this week episode cards do not display the "rising in the feed..." text.
- [x] Hot this week episode cards only show the specified elements.
- [x] Layout remains visually balanced after removing the text.

## Live Session Logs
- (Done) Removed reason/subreddit/voice/duration/download-progress text from Hot This Week episode cards so cards now show only icon, rank, title, likes/plays, and like/download controls; added regression coverage in `test/src/app/hot-this-week-card-polish.test.tsx`.
