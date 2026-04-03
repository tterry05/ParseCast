type AudioStatus = {
  id: string;
  currentTime: number;
  playbackState: string;
  timeControlStatus: string;
  reasonForWaitingToPlay: string;
  mute: boolean;
  duration: number;
  playing: boolean;
  loop: boolean;
  didJustFinish: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  playbackRate: number;
  shouldCorrectPitch: boolean;
};

type PlaybackStatusUpdateListener = (status: AudioStatus) => void;
type PlayerEventName = "playbackStatusUpdate";
type PlayerSubscription = {
  remove: () => void;
};

let nextSetAudioModeDelayMs = 0;
let setAudioModeCallCount = 0;

class MockAudioPlayer {
  public currentStatus: AudioStatus = {
    id: `player-${Math.random().toString(36).slice(2, 10)}`,
    currentTime: 0,
    playbackState: "readyToPlay",
    timeControlStatus: "paused",
    reasonForWaitingToPlay: "noItemToPlay",
    mute: false,
    duration: 30,
    playing: false,
    loop: false,
    didJustFinish: false,
    isBuffering: false,
    isLoaded: true,
    playbackRate: 1,
    shouldCorrectPitch: true,
  };

  private statusListeners = new Set<PlaybackStatusUpdateListener>();

  addListener(eventName: PlayerEventName, listener: PlaybackStatusUpdateListener): PlayerSubscription {
    if (eventName !== "playbackStatusUpdate") {
      return { remove: () => undefined };
    }

    this.statusListeners.add(listener);
    return {
      remove: () => {
        this.statusListeners.delete(listener);
      },
    };
  }

  private emit(): void {
    this.statusListeners.forEach((listener) => {
      listener(this.currentStatus);
    });
  }

  play(): void {
    this.currentStatus = {
      ...this.currentStatus,
      playing: true,
      didJustFinish: false,
      timeControlStatus: "playing",
    };
    this.emit();
  }

  pause(): void {
    this.currentStatus = {
      ...this.currentStatus,
      playing: false,
      timeControlStatus: "paused",
    };
    this.emit();
  }

  async seekTo(seconds: number): Promise<void> {
    this.currentStatus = {
      ...this.currentStatus,
      currentTime: seconds,
      didJustFinish: false,
    };
    this.emit();
  }

  remove(): void {
    this.statusListeners.clear();
    playerRegistry.delete(this);
  }
}

const playerRegistry = new Set<MockAudioPlayer>();

export async function setAudioModeAsync(_mode: {
  allowsRecording?: boolean;
  playsInSilentMode?: boolean;
  shouldPlayInBackground?: boolean;
  shouldRouteThroughEarpiece?: boolean;
  interruptionMode?: "mixWithOthers" | "doNotMix" | "duckOthers";
}): Promise<void> {
  setAudioModeCallCount += 1;
  if (nextSetAudioModeDelayMs > 0) {
    const delay = nextSetAudioModeDelayMs;
    nextSetAudioModeDelayMs = 0;
    await new Promise<void>((resolve) => {
      setTimeout(resolve, delay);
    });
  }
  return;
}

export function createAudioPlayer(_source?: unknown, _options?: { updateInterval?: number }): MockAudioPlayer {
  const player = new MockAudioPlayer();
  playerRegistry.add(player);
  return player;
}

const moduleDefault = {
  createAudioPlayer,
  setAudioModeAsync,
};

export default moduleDefault;

export function __resetExpoAudioMock(): void {
  playerRegistry.forEach((player) => {
    player.remove();
  });
  playerRegistry.clear();
  nextSetAudioModeDelayMs = 0;
  setAudioModeCallCount = 0;
}

export function __setNextSetAudioModeDelay(delayMs: number): void {
  nextSetAudioModeDelayMs = Math.max(0, Math.round(delayMs));
}

export function __getSetAudioModeCallCount(): number {
  return setAudioModeCallCount;
}

export function __getActiveAudioPlayerCount(): number {
  return playerRegistry.size;
}
