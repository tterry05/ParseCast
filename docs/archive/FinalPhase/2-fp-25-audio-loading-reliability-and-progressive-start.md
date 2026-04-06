# FP-25: Audio Loading Reliability and Progressive Start

## Metadata
- Stage: Final Phase
- Epic: Playback Reliability
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a listener, I want playback to start reliably and quickly without getting stuck in loading, so I do not need to leave and re-enter screens to recover.

## Scope
- Fix stuck "audio is still loading" behavior so playback recovers automatically.
- Improve startup behavior to begin playback as soon as playable data is available.

## Implementation Contract
### Product Behavior
1. Play requests do not remain indefinitely in a loading state.
2. Playback starts automatically once media is ready without requiring navigation retries.
3. Start latency is reduced via progressive start behavior.

### Technical Implementation
1. Harden player state transitions around loading/buffering/ready events.
2. Ensure loading watchdog/retry logic is explicit and bounded.
3. Use existing Expo audio/runtime capabilities for progressive start; avoid introducing incompatible media stack changes.

## Acceptance Criteria
1. Repro path for stuck loading is resolved.
2. Playback starts once ready without manual back/forward workaround.
3. Player state remains coherent across Home, mini player, and full player.
4. Regression coverage exists for loading->ready transitions.

## QA Checklist
- Slow-network scenario starts playback once enough data is available.
- No persistent loading toast/message after media becomes ready.
- Player controls remain responsive while buffering.

## Dependencies
- None

## Out of Scope
- CDN/backend media pipeline redesign.
- New third-party audio libraries.

## Definition of Done
- ACs met with targeted tests and validation evidence.
- SQL todo status updated to done/blocked.

