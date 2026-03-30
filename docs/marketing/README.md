# ParseCast Marketing Operating Kit

This folder contains the complete, implementation-ready marketing package for ParseCast.

## What is included

1. [`audience-segmentation-and-messaging.md`](./audience-segmentation-and-messaging.md)  
   Product understanding, ICPs, audience segments, positioning, and messaging pillars.
2. [`go-to-market-and-launch-experiments.md`](./go-to-market-and-launch-experiments.md)  
   90-day launch plan, budget guidance, funnel model, KPI framework, and experiment backlog.
3. [`channel-roi-targeting-and-promotions.md`](./channel-roi-targeting-and-promotions.md)  
   Channel prioritization, targeting setup, promotions/credits, and optimization guardrails.
4. [`copy-and-prompt-library.md`](./copy-and-prompt-library.md)  
   Ready-to-use ad copy + Gemini “nano banana” and Remotion asset prompt packs.

## Product baseline used for marketing claims

Use these as truth constraints when writing ads and landing pages:

- Core promise: “Turn Reddit into audio” with one input field for Reddit URL/path/post ID (`app\(tabs)\index.tsx`).  
- Input flexibility: full Reddit URLs, `redd.it` links, `/r/...` paths, or raw post IDs (`src/utils/reddit-url.ts`).  
- Daily generation policy defaults to 50/day and can be remotely configured (`supabase/migrations/20260325050000_threadcast_schema.sql`).  
- Cache-first behavior can return cached audio and override requested voice by policy (`supabase/functions/generate-audio/index.ts`, `src/features/generation/hooks/useGenerateAudio.ts`).  
- Weekly “Hot Stories” feed exists and publishes 5 curated picks (`supabase/functions/admin-curation-publish/index.ts`, `app/(tabs)/hot-stories.tsx`).  
- Monetization: AdMob + RevenueCat wiring exists, with `pro_access` entitlement and premium feature docs (`src/services/monetization/*.ts`, `docs/premium-features/README.md`).

## Quick execution order (marketing team)

1. Finalize positioning + segment priorities from [audience-segmentation-and-messaging.md](./audience-segmentation-and-messaging.md).
2. Pick budget scenario from [go-to-market-and-launch-experiments.md](./go-to-market-and-launch-experiments.md).
3. Launch top 3 channels from [channel-roi-targeting-and-promotions.md](./channel-roi-targeting-and-promotions.md).
4. Build first 12 creatives with [copy-and-prompt-library.md](./copy-and-prompt-library.md).
5. Run Week 1–4 experiment slate and keep only winners.

## Critical claim guardrail

There is a policy tension between “hard 50/day” defaults and historical “unlimited generations” premium copy in older docs.  
Until product confirms final entitlement behavior, avoid public promises of unlimited generations; message Pro as **“higher limits + premium listening features”**.
