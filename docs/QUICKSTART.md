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

## 6) Dev Client Setup (for native testing)

For features requiring native integration (background playback, advanced audio libraries), use the Expo Dev Client:

### Prerequisites

- Install [EAS CLI](https://docs.expo.dev/eas/install/): `npm install -g eas-cli`
- Ensure you have Apple Developer or Google Play credentials (for device builds)
- Have a physical device or emulator connected

### Building a Dev Client

**Android (APK):**
```bash
# Cloud build via EAS
npm run build:dev:android

# Local build (faster, if you have Android build tools)
npm run build:dev:android:local
```

**iOS (Physical device only):**
```bash
npm run build:dev:ios
```

### Running the Dev Client

1. Install the built dev client on your device/emulator
2. Start the Metro bundler with dev client support:
   ```bash
   npm run start:dev-client
   ```
3. The app will auto-connect and load the latest bundle
4. Native modules and debug features are now available

### Notes

- Dev builds use the `development` profile in `eas.json` with `developmentClient: true`
- Each rebuild includes the Expo modules required for native integration
- For persistent testing, leave `npm run start:dev-client` running while iterating
- See [official docs](https://docs.expo.dev/develop/development-builds/introduction/) for troubleshooting

See [docs index](./README.md), [key & secret setup](./keys-setup-guide.md), and [Supabase update quickstart](./supabase/QUICKSTART.md) for full setup details.
