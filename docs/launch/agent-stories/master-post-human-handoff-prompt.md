# Master Post-Human Handoff Prompt

Use this prompt only **after** the human has completed all dashboard/setup tasks in:

- `docs/launch/guides/human-click-by-click-launch-guide.md`

---

## Prompt to give the coding agent

You are finishing ParseCast launch readiness after human dashboard setup is complete.

Read first:

1. `docs/launch/guides/human-click-by-click-launch-guide.md`
2. `docs/launch/agent-stories/README.md`

Human-completed prerequisites are done (do not re-ask unless verification fails):

- RevenueCat project/apps/products/offering/entitlement are configured.
- AdMob app IDs and unit IDs are created.
- EAS env vars are populated for release profile.
- Website legal/support URLs are public and stable.
- Resend domain is verified and Supabase SMTP is configured.

Your job:

1. Implement remaining launch code gaps (subscriptions, restore, entitlement sync, ads behavior hardening, and release checks), with strict TypeScript and no `any`.
2. Keep behavior deterministic for monetization and gating.
3. Ensure RevenueCat user purchase and restore flows are fully user-visible and robust.
4. Ensure free/pro ad behavior is consistent and policy-safe.
5. Ensure any docs touched stay aligned with runtime behavior.
6. Run validations:
   - `npm run typecheck`
   - `npm run test -- --runInBand`
7. Provide a concise final report with:
   - files changed
   - key behavior added/fixed
   - test/typecheck outcomes
   - any remaining blocker list (if any)

Constraints:

- Do not expose secrets in client code.
- Do not introduce off-spec frameworks/libraries.
- Do not skip validation.
- Keep edits surgical and aligned with current architecture.

If all checks pass and no blockers remain, mark launch engineering as go-ready.

---

## Fast Operator Mode (optional short prompt)

Human setup is complete per `docs/launch/guides/human-click-by-click-launch-guide.md`.  
Implement all remaining launch engineering work end-to-end, run `npm run typecheck` and `npm run test -- --runInBand`, then return a go/no-go report with changed files and blockers.

