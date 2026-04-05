> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\marketing\audience-segmentation-and-messaging.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# ParseCast Audience Segmentation & Messaging Blueprint

## 1) Product understanding (for marketing accuracy)

ParseCast is a mobile app that converts Reddit posts into narrated audio episodes with a cache-first backend and a short path from input to playback.

### Product truths to anchor all messaging

- Users can input a full Reddit URL, `redd.it` short link, `/r/...` path, or raw post ID.  
- Core home CTA is “Turn Reddit into audio.”  
- Daily usage defaults to 50 generations/day (remote configurable).  
- Weekly “Hot Stories” feed publishes exactly 5 curated picks.  
- Voice selection exists, but cached content can override requested voice based on cache policy.  
- Anonymous onboarding is supported; account sign-in unlocks saved library continuity.  
- Monetization stack supports Pro entitlement (`pro_access`) plus ads for free-tier experiences.

## 2) Ideal customer profile (ICP)

**Primary ICP**  
Mobile-first Reddit readers/listeners (18–39) who regularly consume long text threads but often cannot read in-context (commute, chores, gym, dog walk, low-attention moments).

**Secondary ICP**  
Curation-heavy users who want “what’s worth listening to this week,” plus power users who save and organize stories.

## 3) Audience segments

## Segment A — “Reddit-on-the-go listeners” (Core acquisition)

- **Who**: Daily Reddit users, heavy on story/advice/drama/tech communities.
- **JTBD**: “Let me keep up with Reddit when I can’t look at my phone.”
- **Pain**: Reading long threads is time- and attention-heavy.
- **Value prop**: 1 input -> playable audio in seconds.
- **Best channels**: Apple Search Ads, Google App Campaigns, Reddit Ads.
- **Core message**: “Your favorite Reddit threads, now hands-free.”

## Segment B — “Productivity multitaskers” (Broad reach)

- **Who**: Professionals/students who consume spoken content while commuting or doing routine tasks.
- **JTBD**: “Turn dead time into interesting listening.”
- **Pain**: Too much text, not enough focused reading time.
- **Value prop**: Audio-first consumption and quick resume/playback flow.
- **Best channels**: Google UAC, YouTube Shorts creatives, Meta retargeting.
- **Core message**: “Convert reading backlog into listenable moments.”

## Segment C — “Story curators & social sharers” (Retention + referrals)

- **Who**: People who love sharing wild Reddit posts and recommendations.
- **JTBD**: “Find and share the best stories before everyone else.”
- **Pain**: Discoverability and consistency of quality content.
- **Value prop**: Weekly Hot Stories + saved library behavior.
- **Best channels**: Reddit organic + creator content + short-form social.
- **Core message**: “Discover this week’s 5 hottest stories, ready to play.”

## Segment D — “Premium depth listeners” (Monetization)

- **Who**: Existing engaged users who hit limits and want better listening controls.
- **JTBD**: “Give me higher limits, better voices, and fewer interruptions.”
- **Pain**: Quota pressure, voice constraints, feature gating.
- **Value prop**: Pro tier with premium listening utilities (advanced voice set, stronger playback controls, and ad-free listening).
- **Best channels**: In-app upgrade surfaces, lifecycle messaging, retargeting.
- **Core message**: “Upgrade for a smoother, more powerful listening workflow.”

## 4) Positioning statement

**For people who love Reddit but can’t always read it, ParseCast is the fastest way to turn Reddit stories into audio—so you can keep up hands-free, discover weekly curated picks, and build your own listening library.**

## 5) Messaging pillars

## Pillar 1 — Frictionless conversion

- **Proof point**: Flexible Reddit input formats and direct generation flow.
- **Message**: “Paste anything Reddit-like. We’ll handle the rest.”

## Pillar 2 — Time reclaimed

- **Proof point**: Audio playback UX built for mobile sessions.
- **Message**: “Turn scroll time into listen time.”

## Pillar 3 — Discovery that feels curated

- **Proof point**: Hot Stories weekly pick model (5 published picks).
- **Message**: “Start with what’s actually worth your attention.”

## Pillar 4 — Personal listening control

- **Proof point**: Voice options, account-linked library, player controls.
- **Message**: “Listen your way, not just read their way.”

## Pillar 5 — Upgrade path for power users

- **Proof point**: Entitlement-backed Pro architecture and premium feature docs.
- **Message**: “When you outgrow free, Pro removes friction.”

## 6) Claim guardrails (must-follow for ads and landing pages)

1. **Do not promise “unlimited generations” publicly** until product confirms entitlement behavior against hard-limit policy defaults.  
2. If promoting voice choice, include cache-policy-safe phrasing:
   - “Voice choice available; cached stories may return existing voice for speed.”
3. Keep privacy wording platform-safe:
   - No claim of cross-app tracking dependence.
   - Follow ATT and Google Play ad policy-compliant language.
4. Never imply endorsement/partnership with Reddit itself unless contractually true.

## 7) Message matrix by funnel stage

| Funnel Stage | User Mindset | Message Angle | Example Hook |
|---|---|---|---|
| Awareness | “What is this?” | Novel utility + speed | “Turn Reddit into audio in one tap.” |
| Consideration | “Will this fit my routine?” | Time-saving use cases | “Commute, gym, chores — never lose the thread.” |
| Activation | “Can I trust it?” | Input flexibility + quick first win | “Paste URL, short link, or post ID.” |
| Retention | “Why come back?” | Weekly curation + saved library | “Your 5 hottest stories are ready every week.” |
| Monetization | “Is Pro worth it?” | Friction removal | “Higher limits and premium listening tools.” |

## 8) Segment-specific headline bank

### Segment A
- “Read less. Listen more.”
- “Reddit stories, now hands-free.”
- “From subreddit to soundtrack in seconds.”

### Segment B
- “Your commute just got way more interesting.”
- “Turn downtime into story time.”
- “Audio Reddit for real life moments.”

### Segment C
- “This week’s hottest 5 stories, already curated.”
- “Never miss the threads everyone talks about.”
- “Find. Play. Share.”

### Segment D
- “Built for heavy listeners.”
- “Upgrade your Reddit listening stack.”
- “Go Pro when free isn’t enough.”

## 9) Landing page block order (high-conversion structure)

1. **Hero**: “Turn Reddit into audio.”  
2. **How it works (3 steps)**: Paste -> Generate -> Listen.  
3. **Use cases**: commute / chores / gym / winding down.  
4. **Trust block**: weekly curated picks + account sync + clear quota messaging.  
5. **Feature split**: Free vs Pro (with approved claims only).  
6. **Social proof**: quote-style testimonials or beta feedback.  
7. **CTA stack**: “Get the app” + “See Hot Stories.”

## 10) Implementation notes for the team

- Use **Segment A** as default paid UA target for first 30 days.
- Build separate creative sets for:
  - “URL conversion” (utility angle),
  - “Hot Stories” (curation angle),
  - “Upgrade” (power-user angle).
- Keep every creative mapped to one pillar + one segment + one CTA.
- Add mandatory legal/copy review before shipping any Pro claims.

