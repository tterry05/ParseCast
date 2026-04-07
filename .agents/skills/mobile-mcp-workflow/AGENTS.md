# Mobile MCP Workflow Skill

## Structure

```text
mobile-mcp-workflow/
  SKILL.md
  AGENTS.md
  resources/
    copilot-mcp-config.example.json
    tool-catalog.md
    threadcast-smoke-prompts.md
```

## How to Use

1. Read `SKILL.md` first.
2. Ensure Copilot MCP config contains `mobile-mcp` entry.
3. Boot or connect the target simulator/emulator/device first, then restart Copilot CLI if needed and confirm discovery with `mobile_list_available_devices`.
4. Follow the deterministic action loop from `resources/tool-catalog.md`.
5. Use `resources/threadcast-smoke-prompts.md` when running app smoke checks.

## Scope

This skill is for device automation, UI validation, and smoke testing workflows using `@mobilenext/mobile-mcp`.
