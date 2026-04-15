export type CacheStatus = "hit" | "miss";

// Podcast voices (Gemini)
export const PODCAST_VOICE_IDS = ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"] as const;

// Narration voices (Lemonfox)
export const NARRATION_VOICE_IDS = ["Heart", "Aoede", "Nova", "River", "Echo", "Liam", "Adam"] as const;

// All supported voices
export const SUPPORTED_VOICE_IDS = [...PODCAST_VOICE_IDS, ...NARRATION_VOICE_IDS] as const;
export type VoiceId = (typeof SUPPORTED_VOICE_IDS)[number];
export type GenerationMode = "narration" | "podcast";

export interface Episode {
  id: string;
  redditUrl: string;
  redditUrlHash: string;
  subreddit: string;
  title: string;
  sourcePostId: string | null;
  sourceAuthor: string | null;
  audioUrl: string;
  remoteAudioUrl?: string;
  audioMimeType: string;
  durationSeconds: number | null;
  voiceId: VoiceId;
  generationMode: GenerationMode;
  podcastHostVoiceId: VoiceId | null;
  podcastGuestVoiceId: VoiceId | null;
  generationModel: string;
  generationPromptVersion: string;
  createdAt: string;
  containsSwearing?: boolean;
  sourceIsNsfw?: boolean;
  likeCount?: number;
  playCount?: number;
  likedByMe?: boolean;
}

export interface EpisodeSummary {
  id: string;
  title: string;
  subreddit: string;
  audioUrl: string;
  audioMimeType: string;
  durationSeconds: number | null;
  voiceId: VoiceId;
  generationMode: GenerationMode;
  podcastHostVoiceId: VoiceId | null;
  podcastGuestVoiceId: VoiceId | null;
  generationModel: string;
  generationPromptVersion: string;
  createdAt: string;
  containsSwearing?: boolean;
  sourceIsNsfw?: boolean;
  likeCount?: number;
  playCount?: number;
  likedByMe?: boolean;
}

export interface SavedEpisode {
  episode: Episode;
  savedAt: string;
}

export interface EpisodeWithVisuals extends Episode {
  subredditIconUrl: string;
}
