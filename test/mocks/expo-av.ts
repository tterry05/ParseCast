type AVPlaybackStatusSuccess = {
  isLoaded: true;
  positionMillis: number;
  durationMillis: number | null;
};

type AVPlaybackStatusError = {
  isLoaded: false;
  error: string;
};

type AVPlaybackStatus = AVPlaybackStatusSuccess | AVPlaybackStatusError;
type StatusUpdateHandler = (status: AVPlaybackStatus) => void;

interface CreateSoundOptions {
  shouldPlay?: boolean;
}

class MockSound {
  private status: AVPlaybackStatusSuccess = {
    isLoaded: true,
    positionMillis: 0,
    durationMillis: 30000,
  };

  private onStatusUpdate: StatusUpdateHandler | null;

  constructor(onStatusUpdate?: StatusUpdateHandler) {
    this.onStatusUpdate = onStatusUpdate ?? null;
    this.emitStatus();
  }

  private emitStatus(): void {
    if (this.onStatusUpdate) {
      this.onStatusUpdate(this.status);
    }
  }

  async playAsync(): Promise<void> {
    this.emitStatus();
  }

  async pauseAsync(): Promise<void> {
    this.emitStatus();
  }

  async unloadAsync(): Promise<void> {
    this.emitStatus();
  }

  async getStatusAsync(): Promise<AVPlaybackStatusSuccess> {
    return this.status;
  }

  async setPositionAsync(positionMillis: number): Promise<void> {
    this.status = {
      ...this.status,
      positionMillis,
    };
    this.emitStatus();
  }
}

const soundRegistry = new Set<MockSound>();

export const Audio = {
  setAudioModeAsync: async (_config: {
    allowsRecordingIOS: boolean;
    playsInSilentModeIOS: boolean;
    shouldDuckAndroid: boolean;
    staysActiveInBackground: boolean;
    playThroughEarpieceAndroid: boolean;
  }): Promise<void> => {
    return;
  },
  Sound: {
    async createAsync(
      _source: { uri: string },
      _initialStatus: CreateSoundOptions,
      onStatusUpdate?: StatusUpdateHandler
    ): Promise<{ sound: MockSound }> {
      const sound = new MockSound(onStatusUpdate);
      soundRegistry.add(sound);
      return { sound };
    },
  },
};

const moduleDefault = {
  Audio,
};

export default moduleDefault;

export function __resetExpoAvMock(): void {
  soundRegistry.clear();
}
