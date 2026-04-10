# LastChanges Integration Report Template

Use one copy of this template per story integration run. Save reports under `docs/storys/lastchanges/reports/`.

> A report is complete only when the final integration status is **Pass**.  
> If any run fails, annotate the original story, perform rework, and retest until pass.

## Story Metadata

- Story ID:
- Story Title:
- Tester/Agent:
- Platform: Android (Mobile MCP)
- Build/Commit:
- Test Date:
- Report File:

## 1) Behavior Before

- What users experienced before this story was implemented:
- Screens/routes affected:
- Known defects or inconsistencies:

## 2) What Was Implemented

- Code/database changes made:
- Config/policy updates:
- Stories or dependencies touched:

## 3) Behavior After

- Observed behavior now:
- Screens/routes validated:
- Data/API outcomes validated:

## 4) Expected Behavior Check

- Expected behavior statement:
- Actual behavior summary:
- Meets expectation? (Yes/No):
- If No, what is still wrong:

## 5) Pass/Fail Decision

- Integration status (Pass/Fail):
- Ready to mark story done? (Yes/No):
- Blocking issues (if failed):

## 6) Evidence

- Mobile MCP logs:
- Screenshots/video references:
- Query/test outputs:

## 7) Regression and Risk Notes

- Adjacent features rechecked:
- New risks introduced:
- Follow-up tasks needed:

## 8) Failure Annotation + Rework Loop (Required when status = Fail)

- Original story updated with `## Integration Failure Annotation`? (Yes/No):
- Failure annotation includes report link + failing step + owner? (Yes/No):
- Rework summary:
- Retest history (append one row per attempt until pass):

| Attempt | Date | Rework applied | Result (Pass/Fail) | Evidence |
| ------- | ---- | -------------- | ------------------ | -------- |
| 1       |      |                |                    |          |

- Final retest status (Pass/Fail):
- If still failing, next scheduled retest + owner:
