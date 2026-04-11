---
# Story: Polish Hot This Week search flow

## 🧭 Narrative
Search on Hot This Week should feel deliberate and reversible instead of instant and opaque. The screen needs to show that a search actually ran, then give the user an obvious way to undo it and return to browsing.

## 📋 Notes
- Relevant files: `ParseCast/app/(tabs)/index.tsx`, `ParseCast/src/features/hot-stories/*`
- Apply the search action with a visible delay of roughly 500 ms so the transition is perceptible.
- Pressing Enter in the search field should run the same search path as the button.
- Hide the filters when search starts, and show a reset control after the first search.

## ✅ Acceptance Criteria
- [ ] Search button applies the query with a short visible pending state before the feed updates.
- [ ] Pressing Enter in the search field triggers the same search behavior as tapping Search.
- [ ] Filters collapse automatically when a search starts.
- [ ] A reset search control appears after the first search and clears query/filter state.

## 🗺️ Plan
1. Update the Hot This Week reducer and handlers in `ParseCast/app/(tabs)/index.tsx`.
2. Add the visible search delay and pending state around the current search action.
3. Wire Enter key submission for the search input to the same handler.
4. Add the reset control and ensure it restores the default browse state.

## 🧪 Test Cases
- ID: TC-hot-this-week-search-flow-1
  Given a user enters a query on Hot This Week
  When they tap Search
  Then the screen shows a short pending state before results update
  Label: e2e
  Mobile-testable: yes
- ID: TC-hot-this-week-search-flow-2
  Given the search field is focused
  When the user presses Enter
  Then the same search action runs
  Label: integration
  Mobile-testable: yes
- ID: TC-hot-this-week-search-flow-3
  Given search filters are expanded
  When a search starts
  Then the filters collapse automatically
  Label: unit
  Mobile-testable: no
- ID: TC-hot-this-week-search-flow-4
  Given the user has already searched once
  When they tap Reset
  Then the default browse state returns
  Label: manual
  Mobile-testable: yes

## 🔗 Dependencies
- Blocked by: none
- Blocks: none
- Wave: 1

## 📤 Completion Contract
When done, agent must:
1. git add -A && git commit -m "feat: Polish Hot This Week search flow"
2. Write .agent/status/hot-this-week-search-flow.json: { "status": "COMPLETE", "summary": "...", "files_changed": [...] }
---
