---
name: mobile-mcp-workflow
description: Use mobile-next mobile-mcp for deterministic iOS/Android device automation, UI validation, and smoke testing.
license: Internal repository skill
---

# Mobile MCP Workflow Skill

Use this skill when work requires running or validating real app behavior on iOS/Android simulators, emulators, or connected devices.

## Primary Objective

Run deterministic mobile automation using `@mobilenext/mobile-mcp` so agents can verify user flows, gather screen evidence, and debug UI regressions without brittle guesswork.

Device discovery only sees simulators, emulators, and real devices that are already running, so boot or connect the target device first and then use `mobile_list_available_devices`.

## Required Setup

1. Add `mobile-mcp` to Copilot MCP config (see `resources/copilot-mcp-config.example.json`).
2. Restart Copilot CLI so tools are discoverable.
3. Confirm platform prerequisites:
   - Node.js 18+ (22+ recommended by upstream project)
   - Android Platform Tools for Android devices/emulators
   - Xcode command line tools for iOS simulators/devices

## Recommended Tool Sequence

1. Boot/connect the target device, then `mobile_list_available_devices`
2. `mobile_get_screen_size` + `mobile_get_orientation`
3. `mobile_launch_app`
4. Iterate interaction loop:
   - Prefer `mobile_list_elements_on_screen`
   - fallback to `mobile_take_screenshot`
   - then `mobile_click_on_screen_at_coordinates` / `mobile_type_keys` / `mobile_swipe_on_screen`
5. Capture evidence with `mobile_save_screenshot` into an existing directory
6. Cleanup with `mobile_terminate_app`

## Prompting Rules for Agents

- Always pass an explicit `device` id to every tool call.
- Re-read screen state after each destructive action.
- Prefer accessibility-driven actions before coordinate taps.
- Keep each action/assertion explicit (one observable goal per step).
- Use test accounts; never request personal or sensitive user credentials.

## Failure Handling

- No devices listed: boot the emulator/simulator or connect a device, then retry discovery.
- Action misses target: refresh element list, then retry with updated coordinates.
- App launch failure: verify package/bundle id with `mobile_list_apps`.

## ThreadCast-Specific Uses

- Validate URL submission flow from Home tab to generated player.
- Verify tab navigation and library rendering on small/large screens.
- Run smoke checks after UI or state-management refactors.
