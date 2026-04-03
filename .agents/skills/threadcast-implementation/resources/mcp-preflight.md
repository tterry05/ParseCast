# MCP Preflight for ThreadCast Work

Use this checklist before implementation so changes are grounded in repository and issue context.

## Goal
Use MCP intentionally to reduce blind edits and keep implementation aligned with spec, tasks, and CI signals.

## Recommended MCP Tooling Order

1. **Repository and planning context**
   - `github-mcp-server-get_file_contents`: fetch `spec.txt`, existing docs, and target files.
   - `github-mcp-server-list_issues` / `github-mcp-server-search_issues`: identify scope constraints, blockers, and acceptance criteria.

2. **PR and review context (if on a PR task)**
   - `github-mcp-server-pull_request_read` (`get`, `get_files`, `get_comments`, `get_review_comments`, `get_check_runs`).
   - `github-mcp-server-actions_list` / `github-mcp-server-get_job_logs`: inspect failed checks and logs.

3. **Cross-repo reference checks (when needed)**
   - `github-mcp-server-search_code`: confirm patterns for Expo Router, Supabase edge functions, and strict TS interfaces.

## When to Use Which MCP Path

- **New feature from spec:** file contents + issue list first, then implement.
- **Bug fix from failing CI:** check runs + job logs first, then reproduce locally.
- **PR remediation:** read review comments/threads first, then patch.

## Guardrails

- Keep secrets out of MCP prompts and repository files.
- Prefer minimal retrieval required for the current phase.
- If MCP data conflicts with local files, trust the latest local repository state and surface discrepancy.
