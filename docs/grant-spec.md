# ThreadCast Grant Expansion Specification (v3.0)

## Document Status
- Status: Grant-ready product and platform expansion spec
- Scope: Large, "everything we should build" roadmap that extends `docs/spec.md` and `docs/spec-part-two.md`
- Audience: Founders, product, engineering, growth, and grant reviewers
- Inputs used: Core specs, premium docs, and marketing audience research in `docs/marketing`

## Executive Summary
This specification defines a comprehensive ThreadCast expansion centered on user delight, retention, and sustainable monetization. It includes every founder-requested item from this planning cycle plus an expanded backlog of high-value "could-have" features across discovery, playback, personalization, trust, and growth.

The plan prioritizes:
- Automated and reliable Hot Stories curation without admin babysitting
- Faster and cheaper generation through voice-aware caching and variant reuse
- Better monetization for free users via Spotify-style pre-roll audio ads
- Stronger auth/session reliability with lower friction account UX
- Larger long-term story coverage through storage tiering and aggressive deduplication
- Search and discovery pathways tailored to both free and premium users

## Grant Problem Statement
Reddit has enormous story volume, but high-friction reading makes users miss content during commute, chores, workouts, and low-attention moments. ThreadCast solves this by converting Reddit stories to audio, but the next stage requires:
- Better recurring discovery (not only "paste URL")
- Better reliability under provider volatility (Reddit blocks, edge failures)
- Better free-tier economics while preserving quality
- Better session/account UX so users trust persistence

## North-Star Outcomes
1. Make "open app -> find something worth listening to" consistently under 20 seconds.
2. Keep free-tier experience high quality while monetizing responsibly.
3. Maximize cache reuse and minimize unnecessary generation cost.
4. Build enough surface area that each target segment has a clear reason to return weekly.

---

## Founder-Requested Mandatory Requirements (Normative)
These are hard requirements for this expansion.

### GR-01 Hot Stories auto-refresh without admin interaction
- Hot Stories ingestion and publishing must run automatically on schedule.
- Target cadence: every 72 hours (configurable via remote config).
- No admin action required for standard operation.

### GR-02 Home placement for Hot Stories
- Home screen order must place Hot Stories directly under the "Turn Reddit into audio" input card.
- This row becomes the first discovery surface after generation input.

### GR-03 Audio ads for free users before story playback
- Free tier must support pre-roll audio ad serving before episode playback begins.
- Pro tier remains ad-free.
- Ads must be frequency-capped and policy-compliant.

### GR-04 Save as many stories as possible
- System should maximize durable story coverage (metadata and/or audio) while controlling cost.
- Architecture must include dedup + tiered storage + archive strategy for growth.

### GR-05 Voice-aware cache reuse
- If requested story already has an audio variant in the same voice, return it immediately.
- If the requested voice variant does not exist, generate a new variant and persist it.

### GR-06 Separate account page with bottom-tab return
- Account creation/sign-in should live on a dedicated page, not inline in Settings clutter.
- Primary entry is a clear button; users can return via bottom tabs/navigation.

### GR-07 Session reliability and sign-in persistence
- Auth/session behavior must avoid unexpected sign-outs.
- Token refresh, resume-on-launch, and network recovery are mandatory.

### GR-08 Remove Home "PC" top-right circle icon
- Remove the current Home header circle badge showing "PC".
- Replace with cleaner, utility-first header layout.

### GR-09 In-app search with free quota + premium upgrade path
- Add story discovery search UI:
  - Query by title/keywords
  - Optional subreddit filter
  - Sort selector including `hot` and `best`
- Free users: 3 searches/day default
- Pro users: higher or unlimited quota (remote configurable)

### GR-10 Remove misleading Hot Stories refresh button
- Hot Stories page should auto-refetch on page focus/entry.
- Remove manual "Refresh Feed" button that implies guaranteed new content.

### GR-11 Automatic pipeline once Reddit/edge reliability stabilizes
- Default operating mode is automatic curation.
- Include fallback/degraded mode when Reddit blocks or edge failures spike.

### GR-12 Search should avoid product-side over-throttling
- Do not add restrictive app-level throttles that reduce value.
- Only enforce abuse protection and upstream/provider safety limits.

---

## Product Principles for Grant Phase
1. **Immediate value**: user sees playable content quickly, with minimal taps.
2. **Discovery-first retention**: not every session starts from pasted URL.
3. **Cache-first economics**: generate once, reuse often, store intelligently.
4. **Trustworthy auth**: sessions feel stable and predictable.
5. **Transparent limits**: quotas are explicit, understandable, and fair.
6. **Remote-config operations**: behavior changes without forced app redeploys.

---

## Target Users and Segment-Aligned Expansion
Based on `docs/marketing/audience-segmentation-and-messaging.md`.

### Segment A: Reddit-on-the-go listeners (Core acquisition)
Needs:
- Fast URL conversion
- Reliable generation
- Fresh curated picks near top of Home

Planned value:
- Auto-refreshed Hot Stories under input card
- One-tap generation from curated picks
- Better cache hit latency

### Segment B: Productivity multitaskers (Broad reach)
Needs:
- Hands-free continuity and low-friction playback
- Strong queueing and resume behavior

Planned value:
- Continue Listening row
- Smarter queue/autoplay options
- Session reliability and no surprise sign-outs

### Segment C: Story curators and sharers (Retention/referrals)
Needs:
- Discovery tools beyond manual URLs
- Share-ready content and curation clarity

Planned value:
- In-app search (title + subreddit + sort)
- "Why this was picked" Hot Stories rationale
- Share cards and social actions

### Segment D: Premium depth listeners (Monetization)
Needs:
- Better controls, no ads, higher throughput

Planned value:
- Ad-free premium playback
- Higher search/generation limits
- Advanced voice and personalization controls

---

## End-State UX Specification

## Home Screen (Primary)
Required order:
1. Header (greeting + optional utility actions, no "PC" badge)
2. "Turn Reddit into audio" input card
3. **Hot Stories row directly below input card**
4. Continue Listening
5. Recently Saved / Library rows

Behavior:
- On screen focus: refresh Home data set (quota, library snippets, Hot Stories summary)
- Hot Stories row always attempts fetch on focus, with cached fallback if network fails
- If no picks published, show clear non-false-promise state (no fake refresh CTA)

## Hot Stories Tab
Behavior:
- Auto-fetch on tab open/focus
- Remove manual refresh button
- Show:
  - Week/publish timestamp
  - Last successful refresh timestamp
  - Degraded mode message when pipeline is unhealthy

Admin-only diagnostic hints may remain, but user-facing messaging must stay simple.

## Account UX
Changes:
- Add dedicated `Account` route/screen for sign in, sign up, session management, and recovery.
- Home/Settings include button to open this screen.
- Bottom tabs/navigation supports easy return to Home.

Auth reliability requirements:
- Persist sessions across app relaunch.
- Silent token refresh before expiry.
- Graceful offline behavior and retry queue.
- Session repair path if refresh token invalidates.

---

## Core Functional Specifications

## FS-01 Automated Hot Stories Curation
Pipeline:
1. Scheduled job runs every N hours (default 72h).
2. Harvest candidate posts from configured subreddit/source set.
3. Normalize and dedupe by canonical post hash.
4. Score by engagement, freshness, diversity, and narrative potential.
5. Publish top picks set.
6. Pre-generate preferred voice variants for top picks.

Operations:
- Retries with backoff and run locking.
- Store run diagnostics and confidence score.
- Auto fallback to previous successful set when new run fails.

## FS-02 Voice-Aware Variant Cache Policy
Rule:
- Cache lookup key uses canonical story hash + requested voice.
- If exact voice variant exists, return cached audio immediately.
- If story exists but voice variant missing, generate only missing variant.
- If story missing entirely, generate new base + requested variant.

Remote config keys:
- `cache_precedence_mode`
- `voice_variant_generation_enabled`
- `max_variants_per_story`

## FS-03 Pre-Roll Audio Ads (Free Tier)
Rule:
- Free users receive pre-roll ad before story playback.
- Pro users skip ads entirely.

Serving model:
- Request ad decision at playback start.
- Play ad clip, then start episode.
- Track impression, completion, skip/fail, and fallback to house ad.

Policy constraints:
- Frequency cap per session/day.
- Content safety category filtering.
- Consent and platform policy compliance.

## FS-04 In-App Search Discovery
UI controls:
- Search text input (title/keywords)
- Optional subreddit selector
- Sort selector (`best`, `hot`, optional `new`, `top`)

Quota:
- Free: 3 searches/day default
- Pro: higher or unlimited (configurable)

Behavior:
- Search result list with one-tap "Generate Audio"
- Deduplicate and cache search responses for short TTL
- Avoid unnecessary app-level throttle while preserving abuse controls

## FS-05 Storage and Story Coverage Expansion
Goal: retain as many stories as possible while protecting costs.

Strategy:
- Store canonical metadata for all resolved stories.
- Store audio variants with strict dedupe and content-addressable IDs.
- Tier storage:
  - Tier 1: hot cache (Supabase `audio_cache`)
  - Tier 2: compressed warm archive (lower-cost object tier)
  - Tier 3: metadata-only fallback with on-demand regeneration

Free/low-cost storage options to evaluate:
- Compression/transcoding pass for archive variants
- Intelligent downsampling for low-demand stories
- Optional cold storage provider integration (post-approval)

## FS-06 Reliability During Reddit/Edge Volatility
When provider health degrades:
- Switch curation to degraded mode using last good set + partial updates.
- Display transparent status to users without breaking navigation.
- Continue allowing URL generation where possible.

---

## Master Could-Have Feature Catalog
This section merges previously documented ideas plus new additions for grant scope.

## Carryover Feature Set (U01-U50 from prior roadmap)
U01 Continue listening row on Home.  
U02 Sleep timer (10/20/30/45/60).  
U03 Smart queue (same subreddit / curated / similar tone).  
U04 Autoplay toggle and queue strategy settings.  
U05 Offline downloads for saved stories.  
U06 Playback presets (speed + skip interval + voice profile).  
U07 Chapter markers (intro/body/comments/outro).  
U08 Story length estimate before generation.  
U09 Audio quality selector.  
U10 Skip intro/skip outro controls.  
U11 Dislike-topic feedback for recommendations.  
U12 Follow subreddits + digest recommendations.  
U13 Weekly recap card with listening stats.  
U14 Library search by title/subreddit/date/tag.  
U15 Folder-like collections in library.  
U16 Bulk save/remove in library.  
U17 Share generated episode cards/links.  
U18 Duplicate detection warning pre-generation.  
U19 Pronunciation tuning dictionary.  
U20 Safe mode to hide sensitive themes.  
U21 NSFW preference controls.  
U22 UI language/localization + narration style hints.  
U23 Quick report for poor narration quality.  
U24 Retry with alternate narrative style.  
U25 "Make shorter" / "make longer" intents.  
U26 Comment-weight tuning slider.  
U27 Top-comments count preference.  
U28 Recent input history + fast rerun.  
U29 Favorite voices with pin/star.  
U30 Streaks and achievements.  
U31 Car mode with larger controls.  
U32 Device handoff support (future).  
U33 Accessibility large text + reduced motion.  
U34 Guided onboarding with one-tap examples.  
U35 Voice preview samples.  
U36 "Why this was picked" for curated stories.  
U37 "More like this" action per episode.  
U38 Suppress repetitive source fatigue.  
U39 Editable personal taste profile.  
U40 Generation ETA with stage progress.  
U41 Fallback text summary when audio fails.  
U42 In-player transcript view.  
U43 Waveform scrubber.  
U44 Timestamp notes/bookmarks.  
U45 Quote highlights from comments.  
U46 Mature content warning gate.  
U47 User data export flow.  
U48 Delete-my-data self-service.  
U49 Transparent usage meter + reset timestamp.  
U50 Trust center page (privacy + moderation).

## New Expansion Features (G01+)
G01 Search suggestions/autocomplete from trending subreddit topics.  
G02 "Search pack" cards (drama, relationships, tech, confessions).  
G03 Daily "3 picks for you" personalization strip on Home.  
G04 Save search presets and one-tap rerun.  
G05 Story intent filter (`funny`, `serious`, `advice`, `controversial`).  
G06 Multi-post queue generation from search results.  
G07 Background prefetch of next recommended story while listening.  
G08 Dynamic voice matching by story tone (optional auto mode).  
G09 Story recap mode (2-minute condensed version).  
G10 Comment-only episode mode (skip post body).  
G11 Post-only episode mode (skip comments).  
G12 Side-by-side "best voice for this story" recommendations.  
G13 Premium "studio voice" add-on pack.  
G14 Creator narrator personas with consented synthetic profiles.  
G15 Audio chapters with tap-to-jump timestamps generated by LLM.  
G16 Highlights reel auto-generation for shareable clips.  
G17 Public profile page for shared playlists (optional social layer).  
G18 Collaborative playlist sharing with friends.  
G19 Family plan entitlement with shared premium pool.  
G20 Educational mode (slower pace, clearer enunciation).  
G21 Teen-safe mode with stricter moderation defaults.  
G22 Region-aware curation sources by locale/time zone.  
G23 Voice clone import marketplace (future, policy-gated).  
G24 "Listen later" inbox from share extension.  
G25 Browser extension to send Reddit posts to app queue.  
G26 Smart duplicate merge in user library across variants.  
G27 Library auto-tagging by topic and sentiment.  
G28 Weekly challenge campaigns ("listen to 5 stories").  
G29 Earned perks for engagement streak milestones.  
G30 In-app referral rewards tied to premium trials.  
G31 Adaptive ad load based on retention risk signals.  
G32 Sponsored Hot Story slots with clear labeling.  
G33 Host-read style ad templates for higher relevance.  
G34 House ad system for owned promotion when no-fill.  
G35 A/B-tested onboarding tracks by acquisition source.  
G36 Session continuity sync across multi-device sign-ins.  
G37 Trust badge on stories with high extraction confidence.  
G38 Source quality score shown before generation.  
G39 "Report source issue" path for broken/removed posts.  
G40 User preference sync snapshot backup/restore.  
G41 Moderation explainability panel ("why blocked/hidden").  
G42 Crisis-mode kill switch for problematic subreddits.  
G43 Regional compliance presets (age gates, ad policy flags).  
G44 Accessibility voice command shortcuts.  
G45 Watch companion controls (play/pause/skip/save).  
G46 In-car auto-launch with commute shortcut.  
G47 Offline smart download of recommended stories overnight.  
G48 Energy saver mode (lower bitrate + fewer background requests).  
G49 Edge health widget in admin for quicker issue triage.  
G50 Public status page integration for incident transparency.

---

## Data Model and API Additions

## Tables
- `stories` (canonical story metadata)
- `story_audio_variants` (voice/model specific variants)
- `hot_story_refresh_runs` (automation run health)
- `search_usage_ledger` (quota accounting)
- `search_query_events` (analytics + tuning)
- `audio_ad_events` (impressions, completions, skips, errors)
- `session_devices` (device/session reliability insights)

## API Surface
- `POST /functions/v1/search-story`
- `GET /functions/v1/hot-stories`
- `POST /functions/v1/playback-ad-decision`
- `POST /functions/v1/account-session-repair`
- `POST /functions/v1/story-variant-regenerate`

## Typed response contract requirements
- All endpoints return strict, typed payloads.
- Error objects use explicit machine-readable fields and remediation hints.

---

## Remote Config Domains
- Hot Stories cadence (`hot_stories_refresh_hours`)
- Curation source allowlist and sample sizes
- Search quotas by tier (`free_search_limit_per_day`, `pro_search_limit_per_day`)
- Voice cache policy (`cache_precedence_mode`)
- Ad policy (`preroll_enabled`, caps, cooldowns)
- Storage policy (`archive_transcode_bitrate`, retention windows)
- Auth resilience toggles (`session_repair_enabled`)

---

## Monetization Strategy
Free tier:
- Pre-roll audio ads before playback
- Limited search quota
- Standard voices and capped premium surfaces

Pro tier:
- Ad-free playback
- Higher or unlimited search
- Premium voice set + advanced controls
- Extended library/storage privileges

Principle:
- Monetize without degrading core usefulness.
- Ads should never feel broken, repetitive, or deceptive.

---

## Security, Trust, and Policy
- Preserve strict RLS and least-privilege access.
- Keep all service secrets server-side only.
- Add anti-abuse checks around search and generation automation.
- Log admin/config changes with immutable audit trails.
- Keep moderation and user-report actions transparent and actionable.

---

## Observability and KPIs

## Product KPIs
- Weekly Active Listeners (WAL)
- Time-to-first-play
- Home Hot Stories row engagement rate
- Search -> generation conversion
- D1/D7 retention
- Save-to-library rate
- Free-to-Pro conversion

## Reliability KPIs
- Hot Stories automation success rate
- Cache hit rate (exact voice and any voice)
- Search error rate
- Session refresh success rate
- Playback start success (with/without ad)

## Cost KPIs
- Generation cost per playable minute
- Storage cost per retained story
- Archive retrieval rate
- Ad revenue per free active user

---

## Phased Delivery Plan

## Phase 1: Discovery and UX correctness
- Remove Home "PC" badge
- Reorder Home with Hot Stories under input
- Remove Hot Stories manual refresh CTA
- Add auto-refetch on focus

## Phase 2: Search and account flow
- Dedicated Account screen + nav entry
- Session resilience improvements
- Search UI + API with tiered quota

## Phase 3: Voice variants and cache optimization
- Exact-voice cache lookup
- Variant regeneration path
- Variant storage + metadata evolution

## Phase 4: Audio ads and monetization hardening
- Pre-roll audio ad insertion for free tier
- Ad telemetry and policy controls
- Pro ad suppression verification

## Phase 5: Storage scale and automation maturity
- Tiered storage and archive strategy
- Hot Stories scheduled pipeline default-on
- Degraded mode and incident controls

---

## Acceptance Criteria for Founder Requests
- **AC-GR-01**: Hot Stories publishes automatically on schedule without manual admin action.
- **AC-GR-02**: Home displays Hot Stories row immediately under generation input card.
- **AC-GR-03**: Free-tier playback starts with policy-compliant pre-roll audio ad.
- **AC-GR-04**: Story coverage grows through dedupe + tiered storage with measurable retention.
- **AC-GR-05**: Exact-voice cache hit returns existing audio; missing variant generates and stores.
- **AC-GR-06**: Sign-in/sign-up flows exist on dedicated account page reachable from tab flow.
- **AC-GR-07**: Session persistence survives app relaunch and transient network loss.
- **AC-GR-08**: Home "PC" icon is removed.
- **AC-GR-09**: Search supports title + subreddit + best/hot with 3/day free quota default.
- **AC-GR-10**: Hot Stories tab auto-refetches on entry; no misleading refresh button.
- **AC-GR-11**: Automatic curation mode remains active when provider health is acceptable.
- **AC-GR-12**: Search avoids restrictive product throttling beyond abuse/provider constraints.

---

## Risk Register and Mitigations
- **Risk: Reddit blocking / API volatility**
  - Mitigation: source fallback list, cached feed fallback, degraded-mode messaging.

- **Risk: Audio storage costs scaling too quickly**
  - Mitigation: variant dedupe, archive compression, lifecycle tiering.

- **Risk: Ad experience harms retention**
  - Mitigation: strict caps, relevance controls, fast fallback when no-fill.

- **Risk: Session churn and trust loss**
  - Mitigation: robust token refresh, session repair endpoint, clear account status UI.

- **Risk: Search abuse**
  - Mitigation: quota ledger, abuse heuristics, provider-safe request shaping.

---

## Grant Use-of-Funds Framing (for proposal packaging)
1. Reliability and automation infrastructure (Hot Stories + incident-safe operations)
2. Discovery growth surfaces (search, curated feeds, personalized entry points)
3. Monetization systems (audio ad stack + premium entitlement tuning)
4. Cost optimization (cache variants + storage tiering + archive strategy)
5. Trust and retention (auth resilience + transparency + moderation controls)

## Final Summary
This grant expansion spec turns ThreadCast from a single-flow tool into a durable listening platform: stronger discovery, better reliability, scalable storage, clear free-to-pro value, and a much more trustworthy day-to-day experience.
