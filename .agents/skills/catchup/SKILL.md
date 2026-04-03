---
name: catchup
description: Recover unfinished work from prior sessions, mark completion, and delegate compact plans to parallel subagents.
license: Internal repository skill
---

# Catchup Skill

Use this skill when prior Copilot work was interrupted (rate limits, terminal shutdown, or crashed terminal session) and you want autonomous continuation.

## Primary Objective

Identify unfinished sessions, reconstruct progress, pass compact continuation plans to subagents, and emit durable completion markers that future `/catchup` runs can detect.

## Execution Protocol

1. Confirm repo identity/scope first (`git remote get-url origin` and `git rev-parse --show-toplevel`) before making repo changes.
2. Query `session_store` to find candidate unfinished sessions in the current repository.
3. Exclude sessions already marked as completed by prior catchup runs.
4. Build per-session continuation plans (what is done, what is pending, exact next actions).
5. Delegate execution to subagents to keep parent context window lean.
6. If there are many unresolved sessions, run fleet mode (parallel background subagents) only after all plans are laid out.
7. Emit completion markers when each session is fully completed.

## Session Discovery (SQL-first)

Use query expansion and combine `search_index`, `turns`, `checkpoints`, and `session_files` to detect incomplete work.

Suggested search patterns for unfinished signals:
- `pending OR unfinished OR incomplete OR blocked OR TODO OR remaining OR next steps OR continue`
- `fix OR bug OR crash OR error OR refactor OR implement OR migrate OR test`

Example broad pull:

```sql
SELECT s.id, s.cwd, s.repository, s.branch, s.summary, s.updated_at
FROM sessions s
WHERE s.cwd LIKE '%ParseCast%'
ORDER BY s.updated_at DESC
LIMIT 100;
```

Then inspect each candidate with `turns` + `checkpoints` to infer:
- latest completed milestone
- unresolved steps
- blocker vs actionable status

## Skip Previously Resolved Sessions

A session is already resolved if any prior assistant turn contains this exact marker:

`[CATCHUP_DONE] session_id=<SESSION_ID> status=completed`

Filter those out before planning or delegation.

## Continuation Plan Template (Required)

Build a compact plan for each unresolved session:
1. Objective (what user asked for)
2. Current state (implemented vs pending)
3. Files/surfaces involved
4. Remaining concrete steps
5. Verification command(s)
6. Blockers/decisions needed

Pass this plan directly to a subagent so the parent agent avoids context bloat.

## Delegation Strategy

- **1-2 unresolved sessions:** use a single `general-purpose` subagent sequentially.
- **3+ unresolved sessions (Fleet Mode):** launch multiple `task` calls in parallel with `mode="background"` (one per unresolved session/workstream).
- Use `read_agent` for results and `write_agent` for corrections/refinements.
- Merge outcomes and keep unresolved sessions explicitly marked as `blocked`.

## Completion Signaling (Mandatory)

When a session is truly completed, emit:

`[CATCHUP_DONE] session_id=<SESSION_ID> status=completed`

When the whole catchup run finishes, emit:

`[CATCHUP_RUN_DONE] resolved=<N> unresolved=<M>`

These markers are required so future `/catchup` runs can detect completed recovery work and avoid reprocessing.

## Output Requirements

Return in this order:
1. Ranked unresolved sessions
2. Per-session continuation plans
3. Delegation map (subagent -> session/workstream)
4. Completion markers for resolved sessions
5. Any remaining blockers

## Guardrails

- Do not claim completion if unresolved blockers remain.
- Do not silently skip sessions; classify each as `completed`, `in_progress`, or `blocked`.
- Use non-destructive git behavior.
- Prefer minimal, surgical edits that match repository conventions.
