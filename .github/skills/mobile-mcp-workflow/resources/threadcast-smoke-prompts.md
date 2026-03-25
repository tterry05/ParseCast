# ThreadCast Mobile MCP Smoke Prompts

Use these as templates for future agents after selecting a concrete device id.

## Smoke 1: Launch and basic tab navigation

1. List devices and choose one online device.
2. Launch `com.threadcast.app`.
3. Confirm bottom tabs are visible (`Home`, `Hot Stories`, `Library`, `Settings` or app-localized equivalents).
4. Tap each tab once and verify the screen title/primary content changes.
5. Save screenshots for each tab.

## Smoke 2: URL input and generation flow

1. Launch app and navigate to Home.
2. Find URL input field and enter a valid Reddit post URL.
3. Trigger generation action.
4. Verify loading state appears, then a success/player state appears.
5. Capture screenshot at loading and completed states.

## Smoke 3: Player controls

1. From player screen, locate play/pause and seek controls.
2. Toggle play then pause.
3. Confirm visual state transitions for playback controls.
4. Swipe/scroll if needed to expose additional controls.
5. Save final screenshot.

## Smoke 4: Library and empty/non-empty states

1. Open Library tab.
2. If empty state appears, assert expected CTA text.
3. If episodes exist, open one item and confirm navigation to player/details.
4. Save screenshot.

## Notes

- Replace package name if using debug/dev builds.
- If accessibility list is incomplete, fallback to screenshot + coordinates with careful re-checks.
