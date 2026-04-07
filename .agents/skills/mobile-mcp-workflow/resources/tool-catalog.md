# Mobile MCP Tool Catalog (Practical)

Use this order unless a task explicitly needs a different path.

## 1) Device discovery and setup

- Boot/connect the target simulator, emulator, or real device outside MCP first.
- `mobile_list_available_devices`
- `mobile_get_screen_size`
- `mobile_get_orientation`
- `mobile_set_orientation` (if test needs landscape/portrait)

## 2) App lifecycle

- `mobile_list_apps` (discover package/bundle id)
- `mobile_launch_app`
- `mobile_terminate_app`
- `mobile_install_app` / `mobile_uninstall_app` (when testing release artifacts)

## 3) Screen understanding

- Preferred: `mobile_list_elements_on_screen` (a11y-first and deterministic)
- Fallback: `mobile_take_screenshot`
- Artifact capture: `mobile_save_screenshot` (create the destination directory first)

## 4) Interaction primitives

- Tap: `mobile_click_on_screen_at_coordinates`
- Double tap: `mobile_double_tap_on_screen`
- Long press: `mobile_long_press_on_screen_at_coordinates`
- Scroll/swipe: `mobile_swipe_on_screen`
- Keyboard input: `mobile_type_keys`
- Device nav keys: `mobile_press_button`
- Browser/open-link checks: `mobile_open_url`

## 5) Stable execution loop

1. Observe (`mobile_list_elements_on_screen`).
2. Act (tap/type/swipe).
3. Re-observe immediately.
4. Assert expected state in text.
5. Save screenshot when state changes or on failure.
6. If Metro or another backend has just restarted, relaunch the app before continuing.

## Guardrails

- Do not store credentials in prompts, screenshots, or logs.
- Avoid blind coordinate tapping if a11y elements are available.
- Prefer short, explicit sequences over large ambiguous prompts.
- `mobile_save_screenshot` will not create directories; point it at an existing path.
