# LC-06: Validate final control-plane and generation behavior

## Metadata

- Stage: LastChanges Phase
- Epic: Release Confidence Sweep
- Priority: 4
- Story Type: Bug
- Status: Blocked
- Depends On: LC-03, LC-04, LC-05

## User Story

As release owner, I want a full validation sweep after these semi-in-progress stories land so that admin controls and cache/refund behavior are proven before shipping.

## Scope

Run final validation for refined admin controls, ParseCastWeb admin UX, and cache-hit refund/library behavior. Use Supabase MCP to verify the final app config table shape and ensure only currently supported controls remain. Validate the user-facing cache-hit/refund flow end-to-end and confirm no removed keys are still referenced.

## Intended Files

- `docs/storys/lastchanges/mastercontrol.md`
- `test/src/supabase/functions/*.test.ts`
- `test/src/features/generation/*.test.ts`
- `test/src/projects/parsecastweb/*.test.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] `npm run --silent typecheck`
- [x] `npm test -- --runInBand --watchAll=false`
- [x] `npm run --silent test:smoke`
- [x] Supabase MCP readback confirms config keyset exactly matches current admin controls.

## Validation Plan (prepared before checkpoints)

1. Reconfirm LC-06 scope by reviewing intended files and completed outputs from LC-03/LC-04/LC-05 plus mastercontrol logs.
2. Run the required checkpoint commands exactly as written and capture pass/fail evidence.
3. Use Supabase MCP readback against `public.app_control_config` to verify the runtime config keyset exactly matches the current supported control contract.
4. Record validation evidence in LC-06 and mastercontrol, then set todo `lc-06` status to `done` or `blocked` based on checkpoint outcomes.

## Implementation Notes

- Reviewed LC-06 intended files plus completed outputs from LC-03, LC-04, LC-05, and current `mastercontrol.md` logs before running checkpoints.
- Executed required checkpoint commands exactly as requested and captured empirical results.
- Ran Supabase MCP readback against `public.app_control_config` and compared schema keys against the current supported runtime control contract (`APP_CONTROL_CONFIG_KEYS`).

## Validation Evidence

- `npm run --silent typecheck` ✅ (exit code 0)
- `npm test -- --runInBand --watchAll=false` ❌ (exit code 1)
  - `FAIL test/src/app/library.deletion.test.tsx` (4 failing tests): `TypeError: useLocalSearchParams is not a function`.
  - `FAIL test/src/app/player.imp-16-fixes.test.tsx`: Jest worker terminated after Node heap OOM (`FATAL ERROR: ... heap out of memory`).
- `npm run --silent test:smoke` ✅ (3/3 tests passed)
- Supabase MCP readback (`supabase-execute_sql`, project `rlusbqxbsmueiwlfancr`) ✅
  - `expected_count = 41`, `actual_count = 41`
  - `missing_keys = []`, `extra_keys = []`

## Blockers

- LC-06 cannot be marked complete because the required full-suite checkpoint currently fails (`npm test -- --runInBand --watchAll=false`).

