# ParseCast Quick Start

## 1) Install

```bash
npm install
```

## 2) Configure local env

Create `.env.local`:

```env
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_HCAPTCHA_SITE_KEY=
# Optional override (defaults to https://hcaptcha.com)
EXPO_PUBLIC_HCAPTCHA_BASE_URL=
```

RevenueCat/AdMob keys are optional for early testing.

## 3) Set Supabase edge secrets

Set:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `GEMINI_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` or `SERVICE_ROLE_KEY`

## 4) Apply migrations and deploy functions

```bash
npx --yes supabase db push
```

This applies all migrations in `supabase/migrations/` to the linked project.

Then deploy:

```bash
npm run supabase:deploy:functions
```

If deploying a single function manually, include `--no-verify-jwt` (auth is enforced in-function via `requireAuthContext`).

## 5) Verify and run

```bash
npm run typecheck
npm run ios
# or npm run android
```

See [docs index](./README.md), [key & secret setup](./keys-setup-guide.md), and [Supabase update quickstart](./supabase/QUICKSTART.md) for full setup details.
