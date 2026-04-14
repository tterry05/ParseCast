/**
 * Utilities for working with episode voice configurations.
 * Handles both single-voice (narration) and multi-voice (podcast) episodes.
 */

import type { Episode, VoiceId, GenerationMode } from "@/src/types";

export interface AvailableVoice {
  voiceId: VoiceId;
  role: "narration" | "host" | "guest";
}

/**
 * Derives all available voices from an episode.
 * 
 * For narration episodes: returns the single voice
 * For podcast episodes: returns host and guest voices separately
 * 
 * Fallback behavior:
 * - If podcastHostVoiceId is null, uses voiceId as host
 * - If podcastGuestVoiceId is null, uses voiceId as guest
 */
export function getAvailableVoicesFromEpisode(episode: Episode): AvailableVoice[] {
  const voices: AvailableVoice[] = [];

  if (episode.generationMode === "podcast") {
    // For podcast mode, include host and guest voices with fallback to voiceId
    const hostVoice = episode.podcastHostVoiceId ?? episode.voiceId;
    const guestVoice = episode.podcastGuestVoiceId ?? episode.voiceId;

    // Always add host voice
    voices.push({
      voiceId: hostVoice,
      role: "host",
    });

    // Add guest voice only if it differs from host (to avoid duplicates)
    if (guestVoice !== hostVoice) {
      voices.push({
        voiceId: guestVoice,
        role: "guest",
      });
    }
  } else {
    // For narration mode, use the voice_id as narration
    voices.push({
      voiceId: episode.voiceId,
      role: "narration",
    });
  }

  return voices;
}

/**
 * Check if an episode has multiple distinct voices (for multi-voice UI display).
 * 
 * True if:
 * - Podcast mode with different host and guest voices, OR
 * - Has multiple available voice roles
 */
export function hasMultipleVoices(episode: Episode): boolean {
  if (episode.generationMode === "podcast") {
    const hostVoice = episode.podcastHostVoiceId || episode.voiceId;
    const guestVoice = episode.podcastGuestVoiceId || episode.voiceId;
    return hostVoice !== guestVoice;
  }
  return false;
}

/**
 * Get a label for displaying the voice role in the UI.
 */
export function getVoiceRoleLabel(role: "narration" | "host" | "guest"): string {
  switch (role) {
    case "host":
      return "Host";
    case "guest":
      return "Guest";
    case "narration":
      return "Narrator";
    default:
      return role;
  }
}

/**
 * Format available voices for display (e.g., "Puck & Kore" for multi-voice)
 */
export function formatAvailableVoices(episode: Episode): string {
  const voices = getAvailableVoicesFromEpisode(episode);
  
  if (voices.length === 0) {
    return "Unknown";
  }
  
  if (voices.length === 1) {
    const voice = voices[0];
    return voice ? voice.voiceId : "Unknown";
  }
  
  // For multi-voice, show all voices
  const uniqueVoices = [...new Set(voices.map(v => v.voiceId))];
  return uniqueVoices.join(" & ");
}
