# ThreadCast Quick Start

## 1) Install

```bash
npm install
```

## 2) Configure local env

Create `.env.local`:

```env
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
```

RevenueCat/AdMob keys are optional for early testing.

## 3) Set Supabase edge secrets

Set:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `GEMINI_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` or `SERVICE_ROLE_KEY`

## 4) Apply migrations and deploy functions

- `supabase/migrations/20260325050000_threadcast_schema.sql`
- `supabase/migrations/20260325160000_premium_features.sql`

Then deploy:

```bash
npm run supabase:deploy:functions
```

## 5) Verify and run

```bash
npm run typecheck
npm run ios
# or npm run android
```

See `README.md` and `keys-setup-guide.md` for full setup details.
