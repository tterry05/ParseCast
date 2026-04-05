> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\marketing\go-to-market-and-launch-experiments.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# ParseCast GTM Plan, Budget Model & Launch Experiments

## 1) 90-day objective

Launch a repeatable acquisition + activation system for ParseCast that proves:

1. Which audience + message combo yields the best install-to-first-generation conversion.
2. Which channels can scale while maintaining acceptable CAC.
3. Which in-product cues improve D1/D7 retention and Pro conversion.

## 2) North-star + operating KPIs

## North-star metric

**Weekly Active Listeners (WAL)** who generated or played at least one episode.

## Funnel metrics

- **Install rate** (store CVR from taps).
- **Activation rate**: first generation within first session.
- **TTV (time-to-value)**: app open -> episode ready.
- **D1 / D7 retention**.
- **Save rate**: generated episode saved to library.
- **Hot Stories engagement**: pick opens / tab views.
- **Pro conversion**: free -> pro (when monetization flows are live).

## Paid efficiency

- CPI, CAC, ROAS proxy (if purchase data available), payback window.
- Cost per first generation (CPFG) — preferred early growth metric.

## 3) Budget allocation guidance (first 8 weeks)

## Scenario A: lean budget ($2k–$5k/mo)

- 40% Apple Search Ads (high intent, iOS quality)
- 30% Google App Campaigns (broad scale + ML discovery)
- 20% Reddit Ads (contextual fit with source behavior)
- 10% Retargeting (Meta/Google/Reddit depending on pixel availability)

## Scenario B: growth budget ($10k–$25k/mo)

- 35% Apple Search Ads
- 35% Google App Campaigns
- 20% Reddit Ads
- 10% Retargeting + creator whitelisting

## Scenario C: scale budget ($25k+/mo)

- 30% Apple Search Ads
- 35% Google App Campaigns
- 20% Reddit Ads
- 15% mixed retargeting + creator + experimentation reserve

## Allocation logic

- Apple Search Ads captures explicit App Store intent.
- Google App Campaigns broaden discovery across Search/Play/YouTube/Display.
- Reddit aligns with native user behavior (thread discovery + community trust).
- Retargeting improves conversion of high-intent non-purchasers.

## 4) Launch phases

## Phase 0 (Week 0): instrumentation + asset readiness

- Confirm MMP/event mapping for:
  - install
  - app_open
  - first_generation
  - playback_start
  - save_episode
  - trial_start / pro_purchase (if active)
- Prepare 12 static creatives + 6 short videos.
- Produce store listing variants tied to top message pillars.

## Phase 1 (Weeks 1–2): signal collection

- Launch 3 core angles:
  1. “Turn Reddit into audio”
  2. “Hands-free while commuting/chores”
  3. “Hot Stories weekly picks”
- Minimum 3–5 creatives per angle per channel.
- Optimize for installs + first_generation event where available.

## Phase 2 (Weeks 3–5): activation optimization

- Pause lowest 30% creatives by CPFG.
- Spin winning hooks into fresh formats (UGC-style, feature demo, motion graphic).
- Add onboarding prompts to reduce time-to-first-generation.

## Phase 3 (Weeks 6–8): retention + monetization

- Introduce “save to library” and “Hot Stories” return campaigns.
- Segment retargeting by behavior:
  - installed/no generation,
  - generated/no return,
  - retained/no pro.
- Test Pro conversion messaging (policy-safe copy only).

## 5) Channel-level launch checklist

## Apple Search Ads

- Brand campaign + competitor campaign + category discovery campaign.
- Separate exact vs broad keyword sets.
- Use custom product pages for creative-message alignment.

## Google App Campaigns

- Start with App Install campaign; add engagement campaign once user base exists.
- Upload diverse image/video assets to improve asset-mix learning.
- Feed enough conversion volume before heavy bid edits.

## Reddit Ads

- Build ad sets by subreddit interest clusters:
  - stories/drama/advice,
  - productivity/audio content,
  - tech/news explainers.
- Use keyword + interest + community combo structure.
- Test conversation-safe creatives (native language, no overhype).

## Retargeting (Meta/others)

- Warm audiences only:
  - viewed landing page,
  - store visitor,
  - app installer without first generation.
- Message by friction:
  - “Didn’t know what to paste?” -> show URL examples.
  - “Generated once, didn’t return?” -> weekly picks reminder.

## 6) Experiment backlog (first 30 days)

| ID | Hypothesis | Variant A | Variant B | Success Metric |
|---|---|---|---|---|
| EXP-01 | Utility-first hooks outperform curation-first for cold traffic | “Turn Reddit into audio” | “Hot stories curated weekly” | Lower CPFG |
| EXP-02 | Commute context improves CTR | Generic usage | Commute/gym/chores usage | Higher CTR, same CPFG |
| EXP-03 | Input-flex proof reduces drop-off | Basic CTA | CTA + accepted input examples | Higher first_generation rate |
| EXP-04 | Social-proof-style creative increases install CVR | Feature list | “People use this daily” testimonial format | Higher store CVR |
| EXP-05 | Voice-focused ad improves conversion among power users | General feature ad | “Choose your voice” ad | Better D1 retention |
| EXP-06 | Weekly picks campaign improves D7 | no reminder | “New Hot Stories this week” | D7 uplift |
| EXP-07 | Pro prompt timing matters | immediate upsell | usage-threshold upsell | Higher pro conversion |
| EXP-08 | Short 9:16 motion demo beats static in broad channels | Static card | 15s demo | Lower CPI |

## 7) Creative production cadence

- Weekly output target:
  - 6 new statics,
  - 3 new short videos,
  - 2 refreshed store screenshots.
- Replace ad fatigue assets every 10–14 days.
- Keep at least 3 active hook families per channel.

## 8) Measurement rhythm

- **Daily**: spend, CPI, CPFG, creative-level anomalies.
- **Twice weekly**: channel budget rebalance.
- **Weekly**: cohort retention and message performance review.
- **Bi-weekly**: full experiment decision log (ship/iterate/kill).

## 9) Decision rules

- Pause any creative with CPFG > 1.5x account median after learning minimum.
- Increase budget only on ad sets with:
  - stable CPFG,
  - acceptable install quality (activation + D1 retention),
  - no significant creative fatigue.
- Avoid scaling before at least 2 winning creatives per audience.

## 10) Team operating model

- **Growth lead**: budget + decision framework.
- **Creative strategist**: brief writing and prompt management.
- **Paid buyer**: campaign ops and optimization.
- **Lifecycle/product marketer**: in-app messaging, push/email loops.
- **Analyst**: dashboard, cohort readouts, experiment QA.

## 11) Week-by-week launch sequence (practical schedule)

### Week 1
- Launch channel baselines.
- Gather first creative/segment signals.

### Week 2
- Pause low performers.
- Duplicate top 3 hooks into new visual variants.

### Week 3
- Introduce activation-focused flows and retargeting.

### Week 4
- Ship Hot Stories re-engagement campaigns.
- Start first Pro messaging tests (claim-safe).

### Weeks 5–6
- Deepen channel that has best CPFG + D1.
- Introduce creator whitelisting test (if available).

### Weeks 7–8
- Focus on retention and monetization efficiency.
- Build next-quarter scale plan from proven winners.

## 12) Risk controls

- Strict ad policy compliance checks (Google Play + ATT-sensitive positioning).
- No misleading UI-like ad creatives.
- No unverifiable premium promises.
- Keep one “safe evergreen” campaign active while testing aggressively elsewhere.

