---
name: scaffold-stories
description: Scaffolds a story directory with individual story markdown files and a mastercontrol.md file for subagent orchestration based on a list of todos or a todo file. Use this when the user asks to create scaffolding or stories for a feature or improvement based on a set of notes or todos.
---

# Scaffold Stories

This skill helps you generate a standardized, lightweight story tracking directory (e.g., `docs/storys/<name>`) from a raw list of todos or a file containing ideas. This structure is designed for orchestrating an implementation agent that delegates to subagents through sequential or parallel phases, keeping context focused and execution predictable.

## Usage

Trigger this skill when the user asks to "scaffold stories for <name> using <todos or file path>".

### Input Parameters

You need two pieces of information from the user:

1. `name`: The short name of the initiative (e.g., `nextnext`, `improvement`). This will be used for the directory name (`docs/storys/<name>`) and the story prefixes (e.g., `NN-01`).
2. `todos`: Either raw text containing the tasks, or a path to a file containing the tasks (e.g., `docs/nextnext.md`).

### Step 1: Analyze the Todos

1. If `todos` is a file path, read the file using the `read_file` tool.
2. Break down the raw text into distinct, logical tasks. Group them into phases based on dependencies. Identify which tasks within a phase can be executed in parallel by subagents.
3. For each task, formulate:
   - A short ID (e.g., `NN-01`, `NN-02`) based on the `name`.
   - A concise Title.
   - The User Story (As a..., I want to..., so that...).
   - The Scope/Acceptance Criteria based on the raw text.
   - **Intended Files:** A best-guess list of files or directories this task will modify (to limit the subagent's search space).
   - **Validation Checkpoint:** How the subagent should empirically verify success (e.g., specific test commands, API checks, or UI visual confirmations).

### Step 2: Create the Story Files

For each task, use the `write_file` tool to create a story file (e.g., `docs/storys/<name>/1-nn-01-task-name.md`). Use this exact template:

```markdown
# [ID]: [Title]

## Metadata

- Stage: [Name] Phase
- Epic: [Epic Name]
- Priority: [1, 2, 3...]
- Story Type: [Feature/Refactoring/Bug]
- Status: Pending
- Depends On: [none or IDs]

## User Story

[User Story]

## Scope

[Detailed scope and acceptance criteria derived from the todo]

## Intended Files

- `[file/path/1]`
- `[file/path/2]`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] [Verification step 1 (e.g., Run `npm test [file]`)]
- [ ] [Verification step 2 (e.g., Verify endpoint returns 200)]
```

### Step 3: Create mastercontrol.md

Use the `write_file` tool to create `docs/storys/<name>/mastercontrol.md`. This file acts as the orchestration contract. Use this exact template:

```markdown
# [Name] Master Control

Use this file as the orchestration contract for phased implementation of [Name] stories.

## Agent Instructions: Orchestration & Delegation

**You are the primary execution agent for the entire [Name] Phase.** You must work through the stories systematically in phases.

- Respect dependencies: Complete blocking stories before moving on.
- Parallel execution: Delegate non-dependent stories within the same phase to subagents concurrently.
- Global Context: Always adhere to the project's core architecture and rules.

**For every story you or a subagent picks up, you MUST:**

1.  **Review the Intended Files:** Focus your context window on the specific files listed in the story.
2.  **Develop a detailed Implementation Plan:** Document the code-level steps before writing code.
3.  **Pass the Validation Checkpoint:** Empirically verify the changes using the defined checkpoint steps before marking the story complete.

## Story manifest

| Phase | ID    | Story   | Depends On | Parallelizable | Story Spec                     |
| ----- | ----- | ------- | ---------- | -------------- | ------------------------------ |
| 1     | NN-01 | [Title] | none       | Yes            | [[ID]](./1-nn-01-task-name.md) |

## Execution Plan

1. **Phase 1: [Phase Name]**
   - Address [ID]
   - ...

## Live Session Logs

[Leave this section empty for subagents to fill with execution summaries and validation results as they complete stories]
```

### Step 4: Finalize

After all files are written, summarize the generated structure to the user, highlighting the identified phases, parallelizable tasks, and the inclusion of validation checkpoints.
