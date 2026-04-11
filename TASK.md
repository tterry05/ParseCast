---
# Story: Improve generation processing feedback

## 🧭 Narrative
Generating an episode should never feel like a dead tap. The create screen needs a short-lived processing notice, then a clear handoff to the library or completion notice when the job is ready.

## 📋 Notes
- Relevant files: `ParseCast/app/(tabs)/create.tsx`, `ParseCast/src/features/generation/*`, `ParseCast/src/features/library/*`
- There is no shared notification system today, so add a small local banner/toast path if needed.
- Keep the processing state short and explicit instead of leaving the user on a blank spinner.
- Errors should stay on Create with the current validation copy.

## ✅ Acceptance Criteria
- [ ] Tapping Generate shows a transient processing popup or banner.
- [ ] Once the request queues, the notice clears and the library refreshes or opens with the new job visible.
- [ ] When the episode is ready, the user gets a completion notice that it is now in the library.
- [ ] Failed generation keeps the user on Create and surfaces the existing error state.

## 🗺️ Plan
1. Update the generation submit path in `ParseCast/app/(tabs)/create.tsx`.
2. Add a lightweight processing/completion notice component if no reusable notification primitive exists.
3. Refresh the library state once the generation request queues or completes.
4. Keep failure handling on the create screen and preserve current error copy.

## 🧪 Test Cases
- ID: TC-generation-processing-feedback-1
  Given a valid Reddit URL
  When the user taps Generate
  Then a short processing notice appears
  Label: e2e
  Mobile-testable: yes
- ID: TC-generation-processing-feedback-2
  Given the job queues successfully
  When processing finishes
  Then the library refreshes or opens with the new job visible
  Label: integration
  Mobile-testable: yes
- ID: TC-generation-processing-feedback-3
  Given the backend rejects the request
  When the app receives the error
  Then the current error message remains on Create
  Label: unit
  Mobile-testable: no
- ID: TC-generation-processing-feedback-4
  Given the job is ready
  When the notice completes
  Then the user sees a completion acknowledgement
  Label: manual
  Mobile-testable: yes

## 🔗 Dependencies
- Blocked by: none
- Blocks: none
- Wave: 1

## 📤 Completion Contract
When done, agent must:
1. git add -A && git commit -m "feat: Improve generation processing feedback"
2. Write .agent/status/generation-processing-feedback.json: { "status": "COMPLETE", "summary": "...", "files_changed": [...] }
---
