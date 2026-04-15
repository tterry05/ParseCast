import type { VoiceId } from "@/src/types/episode";

export interface NarrationVoiceConfig {
  id: VoiceId;
  label: string;
  badge?: string; // e.g., "User Favorite", "Tiktok Classic"
  sampleAsset: number | null;
}

export interface PodcastVoiceConfig {
  id: VoiceId;
  label: string;
  sampleAsset: number | null;
}

export const NARRATION_VOICES: NarrationVoiceConfig[] = [
  { id: "Heart", label: "Heart", badge: "User Favorite", sampleAsset: null },
  { id: "Aoede", label: "Aoede", sampleAsset: null },
  { id: "Nova", label: "Nova", sampleAsset: null },
  { id: "River", label: "River", sampleAsset: null },
  { id: "Echo", label: "Echo", badge: "Catchy", sampleAsset: null },
  { id: "Liam", label: "Liam", sampleAsset: null },
  { id: "Adam", label: "Adam", badge: "Tiktok Classic", sampleAsset: null },
];

export const PODCAST_VOICES: PodcastVoiceConfig[] = [
  { id: "Puck", label: "Puck", sampleAsset: require("../../assets/audio/puck.wav") },
  { id: "Kore", label: "Kore", sampleAsset: require("../../assets/audio/kore.wav") },
  { id: "Iapetus", label: "Iapetus", sampleAsset: require("../../assets/audio/lapetus.wav") },
  { id: "Sulafat", label: "Sulafat", sampleAsset: require("../../assets/audio/sulafat.wav") },
  { id: "Umbriel", label: "Umbriel", sampleAsset: require("../../assets/audio/umbriel.wav") },
  { id: "Laomedeia", label: "Laomedeia", sampleAsset: require("../../assets/audio/Laomedeia.wav") },
  { id: "Leda", label: "Leda", sampleAsset: require("../../assets/audio/leda.wav") },
  { id: "Pulcherrima", label: "Pulcherrima", sampleAsset: require("../../assets/audio/pulcherrima.wav") },
  { id: "Zephyr", label: "Zephyr", sampleAsset: require("../../assets/audio/zephyr.wav") },
];

export function getNarrationVoiceConfig(voiceId: VoiceId): NarrationVoiceConfig | undefined {
  return NARRATION_VOICES.find((v) => v.id === voiceId);
}

export function getPodcastVoiceConfig(voiceId: VoiceId): PodcastVoiceConfig | undefined {
  return PODCAST_VOICES.find((v) => v.id === voiceId);
}

export function getVoicePreviewSampleAsset(voiceId: VoiceId): number | null {
  const narrationVoice = getNarrationVoiceConfig(voiceId);
  if (narrationVoice) {
    return narrationVoice.sampleAsset;
  }
  const podcastVoice = getPodcastVoiceConfig(voiceId);
  return podcastVoice?.sampleAsset ?? null;
}
