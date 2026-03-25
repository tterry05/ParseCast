import type { AudioState } from "@/src/types/audio";
import type { Episode, VoiceId } from "@/src/types/episode";
import type { MonetizationState } from "@/src/types/monetization";
import type { UserProfile } from "@/src/types/profile";

export interface AudioSlice extends AudioState {
  setStatus: (status: AudioState["status"]) => void;
  setCurrentEpisode: (episode: Episode | null) => void;
  setProgress: (progress: AudioState["progress"]) => void;
  setBackgroundEnabled: (enabled: boolean) => void;
  setAudioError: (message: string | null) => void;
  resetAudioState: () => void;
}

export type BootstrapStatus = "idle" | "loading" | "ready" | "error";

export interface UserSlice {
  userId: string | null;
  isAnonymous: boolean;
  profile: UserProfile | null;
  bootstrapStatus: BootstrapStatus;
  bootstrapError: string | null;
  voicePreference: VoiceId;
  monetization: MonetizationState;
  setUserSession: (params: { userId: string; isAnonymous: boolean; profile: UserProfile }) => void;
  clearUserSession: () => void;
  setBootstrapStatus: (status: BootstrapStatus, errorMessage?: string | null) => void;
  setVoicePreference: (voicePreference: VoiceId) => void;
  setMonetizationState: (monetization: MonetizationState) => void;
  setProfile: (profile: UserProfile) => void;
  incrementInterstitialCounter: () => void;
  resetInterstitialCounter: () => void;
}

export type AppStore = AudioSlice & UserSlice;
