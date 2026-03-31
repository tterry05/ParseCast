# L05 - Resend Domain Verification and Supabase SMTP Cutover

## Objective

Complete production email delivery infrastructure for ParseCast auth verification.

## Scope

In scope:

- Resend domain verification checklist
- Supabase SMTP configuration checklist
- app/auth copy alignment to real flow
- validation runbook

Out of scope:

- non-auth marketing email campaigns

## Required Inputs (human-provided)

- domain DNS access
- Resend account access
- Supabase project admin access

## Implementation Steps (agent)

1. Prepare domain verification checklist specific to environment.
2. Confirm sender identity strategy.
3. Confirm Supabase SMTP values and secure secret handling practices.
4. Update docs and any in-app auth guidance copy if mismatched.
5. Define and run end-to-end validation steps.

## Validation Steps

- signup confirmation email delivered
- confirmation link works
- user can sign in after confirmation
- no secret leakage in client files

## Completion Criteria

- Auth emails deliver consistently from verified domain-backed sender.
