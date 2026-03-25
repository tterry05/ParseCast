import type { Episode } from "@/src/types/episode";

export type PlaybackStatus = "idle" | "loading" | "playing" | "paused" | "error";

export interface PlaybackProgress {
  positionMillis: number;
  durationMillis: number;
}

export interface AudioState {
  status: PlaybackStatus;
  currentEpisode: Episode | null;
  progress: PlaybackProgress;
  isBackgroundEnabled: boolean;
  errorMessage: string | null;
}
