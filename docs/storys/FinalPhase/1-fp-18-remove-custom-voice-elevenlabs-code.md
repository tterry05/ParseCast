# FP-18: Remove custom voice/ElevenLabs code

## Metadata
- Stage: Final Phase
- Epic: Feature Retirement
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a developer, I want all ElevenLabs and custom voice code removed from the app, so that the codebase is focused only on currently supported narration features.

## Scope and Intent
Remove all traces of custom voice keys and ElevenLabs-specific client logic. This feature is being retired for now.

## Implementation Contract

### Product Behavior
- Settings screen no longer shows an option to add an ElevenLabs key.
- Custom voices are not available for selection during generation.

### Technical Implementation
- Audit `settings.tsx` and delete the API key input UI.
- Search for "elevenlabs" across the project and delete related service methods and types.
- Ensure the backend (`generate-audio` function) only accepts the supported system voices.

## Acceptance Criteria
1. ElevenLabs UI is gone.
2. Codebase is clean of retired voice logic.
