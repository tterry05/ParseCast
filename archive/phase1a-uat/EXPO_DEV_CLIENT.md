# Expo Dev Client: Build & Device Setup (ParseCast)

This document explains how to produce an Expo development client, install it on a physical device, run Metro (dev-server), connect the dev client, and common troubleshooting.

Prerequisites
- Node.js + npm
- EAS CLI (
pm install -g eas-cli)
- Android SDK + adb (for Android device testing) or TestFlight/Xcode for iOS
- USB debugging enabled on Android device

EAS profile (eas.json)
Ensure a development profile with developmentClient: true:

`json
{
  "build": {
    "development": {
      "developmentClient": true,
      "autoIncrement": true
    }
  }
}
`

Build (cloud)
- as build -p android --profile development
- Download APK and install: db install -r <build.apk>

Build (local)
- as build -p android --profile development --local
- Install .apk with db install -r path/to/app.apk

Start Metro (dev-server)
- Recommended short path for Metro on Windows: run from C:\pcmain to avoid dev-client env issues.
- Start server: 
px expo start --dev-client (or 
pm run dev if configured)

Connect a device
- USB / Android:
  1. db devices (confirm device)
  2. db reverse tcp:8081 tcp:8081
  3. Open dev-client and connect to localhost or scan QR from Expo DevTools
- LAN:
  1. Ensure phone & machine on same Wi‑Fi
  2. Start Metro (LAN) and scan QR or enter URL in dev-client
- iOS: install via TestFlight (cloud build) or use local Xcode install; use LAN or tunnel if needed

Troubleshooting & tips
- Disable the dev-client floating "Tools" button (it can intercept top-right taps)
- Clear Metro cache: 
px expo start -c
- If env vars not applied, run Metro from short path and ensure .env exists

Automation & test creds
- To drive UAT via Mobile MCP, make sure dev-client is connected
- Generate a test JWT with the test-creds skill:
  PowerShell: $env:TEST_JWT_SECRET = 'your_secret'; node .agents\\skills\\test-creds\\generate-jwt.js

Wipe UAT DB notes (do NOT run on prod)
- Example SQL to reset a UAT user's credits:
`sql
UPDATE user_quotas SET subscription_credits = 0, premium_expires_at = NULL WHERE user_id = '<uat-id>';
`

Checklist
- Build dev client (EAS)
- Install on device
- Start Metro from short path
- Connect dev-client and disable Tools overlay
- Run Mobile MCP tests and capture screenshots
