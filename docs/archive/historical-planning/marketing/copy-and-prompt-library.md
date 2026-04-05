> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\marketing\copy-and-prompt-library.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# ParseCast Copy + Prompt Library

This file provides ready-to-run assets for ad copy, Gemini image generation (“nano banana”), and Remotion video creation.

---

## 1) Brand voice system for creatives

- **Tone**: smart, quick, useful, non-hype.
- **Character**: “helpful audio shortcut for people who already love Reddit.”
- **Avoid**: exaggerated claims, fake urgency, unverifiable outcomes.
- **Mandatory truth**: mention Reddit-source utility without implying official Reddit partnership.

---

## 2) Copy library (channel-ready)

## A) Short headline bank (<= 35 chars)

- Turn Reddit into audio
- Read less, listen more
- Your threads, now hands-free
- Stories you can listen to
- From subreddit to soundtrack
- Hot Reddit picks, weekly
- Listen while you multitask
- Reddit stories in your pocket
- Keep up without screen time
- Audio for your favorite threads

## B) Primary text bank (short form)

1. Paste a Reddit link. Get a playable audio episode in seconds.  
2. Commute, chores, gym — keep up with Reddit hands-free.  
3. Discover this week’s hottest story picks, already curated.  
4. Save your favorite stories and build your listening library.  
5. Stop bookmarking threads you never finish. Start listening instead.

## C) Store description variants

### Variant 1 (utility first)
ParseCast turns Reddit posts into audio so you can listen anywhere. Paste a URL, short link, path, or post ID and start playback fast.

### Variant 2 (lifestyle first)
Turn idle moments into story moments. ParseCast converts Reddit threads into listenable episodes for commutes, workouts, and daily routines.

### Variant 3 (discovery first)
Don’t know where to start? Open Hot Stories for curated weekly picks, then save favorites to your library.

## D) CTA bank

- Get ParseCast
- Start listening now
- Paste and play
- Try your first story
- Hear this week’s picks
- Build your audio library

---

## 3) Creative concept packs

## Concept Pack 01 — “One input, instant audio”
- Hook: Frictionless conversion.
- Visual: phone UI + Reddit link -> waveform.
- CTA: “Turn Reddit into audio.”

## Concept Pack 02 — “Hands-free life moments”
- Hook: Commute + chores + gym.
- Visual: split scenes with earbuds and lock-screen playback.
- CTA: “Read less, listen more.”

## Concept Pack 03 — “Hot Stories”
- Hook: Curation and social relevance.
- Visual: weekly top 5 card stack.
- CTA: “Start with what’s hot this week.”

## Concept Pack 04 — “Power listener upgrade”
- Hook: fewer interruptions + premium listening flow.
- Visual: free vs pro comparison cards.
- CTA: “Upgrade your listening workflow.”

---

## 4) Gemini “nano banana” image prompts

Use these in Gemini image generation workflows. Replace bracket tokens.

## Global style preset (prepend to every prompt)

“Mobile app performance ad creative, high readability, modern typography, clean hierarchy, strong focal subject, realistic lighting, no clutter, no copyrighted brand logos, no watermarks, 9:16 unless specified.”

## Prompt 1 — Hero utility ad (9:16)

Create a vertical performance ad image for a mobile app called ParseCast.
Scene: a hand holding a phone, on-screen UI metaphor of Reddit link transforming into audio waveform.
Mood: fast, useful, modern.
Headline text on image: "Turn Reddit into audio".
Subtext: "Paste a link. Press Go. Listen anywhere."
Color direction: dark charcoal + vibrant green accent.
Composition: center-weighted, clear space for CTA button.
Output: 1080x1920, app-ad style, highly legible text.

## Prompt 2 — Commute lifestyle (9:16)

Generate a vertical ad visual showing a commuter with wireless earbuds on public transit, phone displaying waveform playback.
Overlay text: "Your commute = story time".
Secondary line: "Hands-free Reddit listening".
Style: realistic photography look with subtle UI overlays.
Color palette: cool neutrals with green accent highlights.
No brand logos from third-party platforms.
Output: 1080x1920.

## Prompt 3 — Hot Stories weekly card (4:5 and 1:1 variants)

Create a social graphic for "Hot Stories This Week".
Visual: stacked cards numbered #1 to #5 with short teaser lines and subreddit-like tags.
Design language: editorial + app-native.
Overlay title: "Top 5 stories, ready to play".
Provide two outputs: 1080x1350 and 1080x1080.
High contrast text, clean card UI motifs.

## Prompt 4 — Comparison (free vs pro) (9:16)

Create a comparison-style ad creative with two columns labeled "Free" and "Pro".
Show concept-level benefits (higher limits, premium listening controls, advanced voice options) with iconography.
Keep claims generic and policy-safe.
Headline: "Built for casual and power listeners".
Visual style: minimal dashboard aesthetic.
Output: 1080x1920.

## Prompt 5 — UGC thumbnail style (9:16)

Design a UGC-style thumbnail frame for a short video ad.
Scene: creator pointing at phone screen with surprised-positive expression.
Overlay text: "I turned this Reddit thread into audio".
Subtext: "and listened while cleaning".
Style: authentic, slightly raw, but clean and legible.
Output: 1080x1920.

## Prompt 6 — App store screenshot background set (portrait)

Generate 5 cohesive screenshot background concepts for a mobile app store listing.
Themes:
1) Turn Reddit into audio
2) Works with links, short links, and IDs
3) Hot Stories weekly picks
4) Save to library
5) Premium listening controls
Style: consistent visual identity, subtle gradients, clean whitespace for UI overlays.
Output each at 1290x2796.

---

## 5) Remotion prompt/storyboard library

Use these prompts with your Remotion generation workflow or as briefs for building compositions.

## Remotion Spec A — 15s performance ad (utility angle)

Objective: drive installs and first generation.
Duration: 15 seconds.
Format: 1080x1920, 30fps.
Scenes:
1) 0–3s: Hook text "Turn Reddit into audio".
2) 3–7s: Input demo animation (URL -> Go button).
3) 7–11s: Waveform/player + lifestyle cutaway.
4) 11–15s: CTA card "Start listening with ParseCast".
Animation style: smooth slide + scale, subtle easing, fast tempo.
Audio direction: light modern beat, clear SFX for tap and waveform reveal.
End frame must hold CTA for at least 1.5s.

## Remotion Spec B — 20s curation angle (Hot Stories)

Objective: increase return usage and awareness.
Duration: 20 seconds.
Format: 1080x1920.
Scenes:
1) 0–4s: "Don’t know what to play?"
2) 4–10s: Reveal weekly Top 5 cards.
3) 10–16s: Tap into one story, playback starts.
4) 16–20s: CTA "See this week’s picks".
Motion language: card stack transitions, parallax depth.

## Remotion Spec C — 30s explainer (mid-funnel)

Objective: educate and reduce hesitation.
Duration: 30 seconds.
Structure:
1) Problem statement (text overload).
2) Product flow (paste -> generate -> listen).
3) Use-case montage (commute/gym/chores).
4) Feature highlights (library + curation + controls).
5) CTA close.
Include on-screen captions for every spoken line.

## Remotion Spec D — Retargeting cutdown 6s bumper

Duration: 6 seconds.
Frame:
1) 0–2s: "Still reading long threads?"
2) 2–4s: "Turn them into audio."
3) 4–6s: "ParseCast — Start now."
Purpose: warm audience reminder.

---

## 6) Voiceover scripts (optional for Remotion renders)

## Script 1 (15s)
“Love Reddit, but no time to read? ParseCast turns threads into audio in seconds. Paste a link, hit go, and listen anywhere.”

## Script 2 (20s)
“Every week, ParseCast curates the hottest stories for quick listening. Open Hot Stories, pick one, and press play.”

## Script 3 (30s)
“Reading every thread takes time. ParseCast converts Reddit posts into audio so you can keep up hands-free. Use any Reddit link, short link, path, or post ID. Listen on your commute, at the gym, or while doing chores. Save favorites, discover weekly picks, and make Reddit fit your day.”

---

## 7) Rapid A/B prompt variants (Gemini + Remotion)

For each concept, generate 3 variants:

- **V1 (Utility)**: speed and simplicity.
- **V2 (Lifestyle)**: real-life listening moment.
- **V3 (Curation)**: “what should I play” solved.

Then score each by:

1. Thumb-stop rate proxy (visual punch),
2. Message clarity in first 2 seconds,
3. CTA readability.

---

## 8) Quality checklist before shipping creative

- Text readable on small screens.
- First frame communicates category and value.
- No policy-risk claims (especially around premium limits).
- CTA appears clearly in last 20% of runtime.
- Creative mapped to one segment + one funnel stage + one KPI.

