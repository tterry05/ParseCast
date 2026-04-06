# ParseCastWeb Foundation

This project hosts ParseCast public web surfaces required for launch operations:

- `/privacy`
- `/terms`
- `/support`
- `/app-ads.txt`
- `/delete` (signed-in account/data deletion)
- `/admin/report-issues` (internal issue triage)
- `/admin/safety-rules` (internal NSFW/safety controls)

## Commands

- Install: `npm install`
- Dev server: `npm run dev`
- Typecheck: `npm run typecheck`
- Build: `npm run build`

## Environment

Copy `.env.example` to `.env.local` and set:

- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_SUPPORT_EMAIL`
- `APP_ADS_TXT_CONTENT`
- `NEXT_PUBLIC_SUPABASE_URL` (required for `/delete` and auth session checks)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (required for `/delete` and auth session checks)
- `NEXT_PUBLIC_HCAPTCHA_SITE_KEY` (reserved for admin/auth follow-up work)
- `SUPABASE_SERVICE_ROLE_KEY` (required for `/admin/report-issues` and `/admin/safety-rules`)

## Content Source

Privacy and Terms pages render the canonical markdown documents from:

- `docs/legal/privacy-policy.md`
- `docs/legal/terms-and-conditions.md`

This keeps launch/legal text aligned between mobile and web.
