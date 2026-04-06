# NN-05: Fix Now Playing UI Rendering, Animation, and Scroll

## Metadata
- Stage: Phase 2
- Epic: NoMoreScope
- Priority: 1
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story
As a user, I want the Now Playing screen to be a static, well-rendered interface that smoothly animates in and out.

## Scope
- **CRITICAL INSTRUCTION FOR SUBAGENT:** There is an image showing the rendering issue located at `nowplayingissue.png` in the project root. You MUST view and analyze this image using your available tools before making any changes. Explicitly understand what the problem is and logically verify why the fix you choose will actually resolve the issue shown in the image. Be super careful to get the solution right.
- Fix the "Out now playing over" rendering so it displays correctly just above the navbar.
- Ensure a smooth top-to-bottom animation occurs when the user clicks back from the Now Playing screen.
- Prevent the Now Playing screen from scrolling vertically (it must be a static screen).
- Fix the issue where bottom button icons on the Now Playing screen fail to render or load slowly.

## Intended Files
- `app/player.tsx` or `src/features/player/...`
- `src/components/...`

## Validation Checkpoint
- [ ] Open the Now Playing screen. Verify it is not scrollable.
- [ ] Verify the bottom button icons render immediately and correctly.
- [ ] Navigate back from the Now Playing screen and verify a smooth top-to-bottom animation.
- [ ] Ensure the 'Now Playing' element rendered above the navbar looks exactly as intended and fixes the issues found in `nowplayingissue.png`.