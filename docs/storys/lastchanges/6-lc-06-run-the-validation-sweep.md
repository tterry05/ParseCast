# LC-06: Validate final control-plane and generation behavior

## Metadata

- Stage: LastChanges Phase
- Epic: Release Confidence Sweep
- Priority: 4
- Story Type: Bug
- Status: Pending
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

- [ ] `npm run --silent typecheck`
- [ ] `npm test -- --runInBand --watchAll=false`
- [ ] `npm run --silent test:smoke`
- [ ] Supabase MCP readback confirms config keyset exactly matches current admin controls.

