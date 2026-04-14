import type { AudioState } from "@/src/types/audio";
import type { Episode, VoiceId } from "@/src/types/episode";
import type { MonetizationState } from "@/src/types/monetization";
import type { UserProfile } from "@/src/types/profile";

export interface AudioSlice extends AudioState {
  playbackSpeed: number;
  queue: Episode[];
  setStatus: (status: AudioState["status"]) => void;
  setCurrentEpisode: (episode: Episode | null) => void;
  setProgress: (progress: AudioState["progress"]) => void;
  setPlaybackSpeed: (speed: number) => void;
  setQueue: (episodes: Episode[]) => void;
  skipNext: () => void;
  skipPrevious: () => void;
  setBackgroundEnabled: (enabled: boolean) => void;
  setAudioError: (message: string | null) => void;
  resetAudioState: () => void;
}

export type BootstrapStatus = "idle" | "loading" | "ready" | "error";

export interface SafetyTogglesState {
  hotStoriesEnabled: boolean;
  accountTabEnabled: boolean;
  sessionDiagnosticsEnabled: boolean;
  bannerMessage: string | null;
  bannerType: "info" | "warning" | "error" | null;
  readOnlyModeEnabled: boolean;
  adsEnabled: boolean;
}

export type SignOutReason = "manual" | "forced_reauth" | "session_missing" | "unknown";
export type AuthFunnelEvent = "account_screen_opened" | "auth_success" | "auth_failure";

export interface SessionRefreshDiagnostics {
  attempts: number;
  successes: number;
  failures: number;
}

export interface AuthDiagnosticsState {
  refresh: SessionRefreshDiagnostics;
  funnel: {
    accountScreenOpened: number;
    authSuccesses: number;
    authFailures: number;
  };
  lastSignOutReason: SignOutReason | null;
  authGuidance: string | null;
}

export interface UserSlice {
  userId: string | null;
  isAnonymous: boolean;
  profile: UserProfile | null;
  bootstrapStatus: BootstrapStatus;
  bootstrapError: string | null;
  voicePreference: VoiceId;
  blockBadLanguageEnabled: boolean;
  monetization: MonetizationState;
  safetyToggles: SafetyTogglesState;
  authDiagnostics: AuthDiagnosticsState;
  setUserSession: (params: { userId: string; isAnonymous: boolean; profile: UserProfile }) => void;
  clearUserSession: () => void;
  setBootstrapStatus: (status: BootstrapStatus, errorMessage?: string | null) => void;
  setVoicePreference: (voicePreference: VoiceId) => void;
  setBlockBadLanguageEnabled: (enabled: boolean) => void;
  setMonetizationState: (monetization: MonetizationState) => void;
  setProfile: (profile: UserProfile) => void;
  setSafetyToggles: (toggles: Partial<SafetyTogglesState>) => void;
  setAuthGuidance: (message: string | null) => void;
  recordSessionRefreshOutcome: (outcome: { attempts: number; success: boolean }) => void;
  recordAuthFunnelEvent: (event: AuthFunnelEvent) => void;
  setLastSignOutReason: (reason: SignOutReason | null) => void;
  incrementInterstitialCounter: () => void;
  resetInterstitialCounter: () => void;
  recordPrerollAttempt: (dayKey: string) => void;
  markPrerollServed: (servedAtIso: string) => void;
  syncPrerollDay: (dayKey: string) => void;
  resetPrerollCounter: () => void;
}

export interface SystemSlice {
  themePreference: "system" | "light" | "dark";
  isGenerationLocked: boolean;
  lockdownReason: string | null;
  configuredDefaultVoiceId: VoiceId;
  configuredDefaultVoiceIdRaw: string | null;
  isOffline: boolean;
  setThemePreference: (themePreference: "system" | "light" | "dark") => void;
  setGenerationLockdown: (locked: boolean, reason?: string | null) => void;
  setConfiguredDefaultVoice: (voiceId: VoiceId, configuredDefaultVoiceIdRaw?: string | null) => void;
  setOfflineStatus: (isOffline: boolean) => void;
  clearGenerationLockdown: () => void;
}

export type AppStore = AudioSlice & UserSlice & SystemSlice;
