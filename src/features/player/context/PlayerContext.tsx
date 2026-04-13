import { createContext, useContext, type ReactNode } from "react";

import { usePlayer as useCreatePlayerState, type PlayerState } from "@/src/features/player/hooks/usePlayer";
import { useBackgroundAudio } from "@/src/hooks/useBackgroundAudio";

const PlayerContext = createContext<PlayerState | null>(null);

interface PlayerProviderProps {
  children: ReactNode;
}

export function PlayerProvider({ children }: PlayerProviderProps) {
  const playerState = useCreatePlayerState();

  // Initialize background audio service and synchronize with player state
  useBackgroundAudio({ enabled: true });

  return <PlayerContext.Provider value={playerState}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerState {
  const playerState = useContext(PlayerContext);

  if (!playerState) {
    throw new Error("usePlayer must be used within a PlayerProvider.");
  }

  return playerState;
}
