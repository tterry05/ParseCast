/**
 * Background Audio Service Tests
 *
 * Tests the background audio service singleton and state management.
 * Note: Full integration tests require the react-native-track-player package.
 */

import { BackgroundAudioService, type BackgroundAudioTrack, type BackgroundAudioState } from "@/src/services/background-audio.service";

describe("BackgroundAudioService", () => {
  let service: BackgroundAudioService;

  beforeEach(() => {
    BackgroundAudioService.resetForTests();
    service = BackgroundAudioService.getInstance();
  });

  afterEach(() => {
    BackgroundAudioService.resetForTests();
  });

  describe("singleton pattern", () => {
    it("should return the same instance", () => {
      const instance1 = BackgroundAudioService.getInstance();
      const instance2 = BackgroundAudioService.getInstance();
      expect(instance1).toBe(instance2);
    });
  });

  describe("initialization", () => {
    it("should initialize without error", async () => {
      await expect(service.initialize()).resolves.not.toThrow();
    });

    it("should handle multiple initialize calls gracefully", async () => {
      await service.initialize();
      await expect(service.initialize()).resolves.not.toThrow();
    });
  });

  describe("track loading", () => {
    it("should accept valid track data", async () => {
      await service.initialize();

      const track: BackgroundAudioTrack = {
        id: "episode-1",
        url: "https://example.com/audio.mp3",
        title: "Test Episode",
        artist: "r/test",
        duration: 300000,
      };

      await expect(service.loadTrack(track)).resolves.not.toThrow();
    });

    it("should handle track with artwork", async () => {
      await service.initialize();

      const track: BackgroundAudioTrack = {
        id: "episode-1",
        url: "https://example.com/audio.mp3",
        title: "Test Episode",
        artist: "r/test",
        artwork: "https://example.com/artwork.jpg",
        duration: 300000,
      };

      await expect(service.loadTrack(track)).resolves.not.toThrow();
    });
  });

  describe("playback controls", () => {
    it("should handle play command without emitting state", async () => {
      await service.initialize();
      const callback = jest.fn();
      service.onStateChange(callback);

      await service.play();
      
      // Command methods should not emit state - only platform events do
      expect(callback).not.toHaveBeenCalled();
    });

    it("should handle pause command without emitting state", async () => {
      await service.initialize();
      const callback = jest.fn();
      service.onStateChange(callback);

      await service.pause();
      
      // Command methods should not emit state - only platform events do
      expect(callback).not.toHaveBeenCalled();
    });

    it("should handle seek command without emitting state", async () => {
      await service.initialize();
      const callback = jest.fn();
      service.onStateChange(callback);

      await service.seek(150000);
      
      // Command methods should not emit state - only platform events do
      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe("platform state changes", () => {
    it("should emit real state changes from platform events", async () => {
      const callback = jest.fn();
      service.onStateChange(callback);

      const platformState: BackgroundAudioState = {
        isPlaying: true,
        currentPosition: 50000,
        duration: 300000,
        trackId: "episode-1",
      };

      service.emitPlatformStateChange(platformState);

      expect(callback).toHaveBeenCalledWith(platformState);
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it("should handle multiple platform state changes", async () => {
      const callback = jest.fn();
      service.onStateChange(callback);

      const state1: BackgroundAudioState = {
        isPlaying: true,
        currentPosition: 10000,
        duration: 300000,
        trackId: "episode-1",
      };

      const state2: BackgroundAudioState = {
        isPlaying: false,
        currentPosition: 150000,
        duration: 300000,
        trackId: "episode-1",
      };

      service.emitPlatformStateChange(state1);
      service.emitPlatformStateChange(state2);

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenNthCalledWith(1, state1);
      expect(callback).toHaveBeenNthCalledWith(2, state2);
    });
  });

  describe("state change callbacks", () => {
    it("should register state change listener", async () => {
      const callback = jest.fn();
      const unsubscribe = service.onStateChange(callback);

      expect(typeof unsubscribe).toBe("function");
    });

    it("should unsubscribe from state changes", async () => {
      const callback = jest.fn();
      const unsubscribe = service.onStateChange(callback);

      unsubscribe();

      // After unsubscribe, listener should not be called
      const state: BackgroundAudioState = {
        isPlaying: true,
        currentPosition: 0,
        duration: 0,
        trackId: null,
      };
      service.emitPlatformStateChange(state);
      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe("cleanup", () => {
    it("should cleanup resources", async () => {
      await service.initialize();
      await expect(service.cleanup()).resolves.not.toThrow();
    });

    it("should handle cleanup without initialization", async () => {
      const freshService = BackgroundAudioService.getInstance();
      await expect(freshService.cleanup()).resolves.not.toThrow();
    });
  });

  describe("error handling", () => {
    it("should handle track loading when not initialized", async () => {
      const track: BackgroundAudioTrack = {
        id: "episode-1",
        url: "https://example.com/audio.mp3",
        title: "Test Episode",
        duration: 300000,
      };

      // Should handle gracefully without throwing
      await expect(service.loadTrack(track)).resolves.not.toThrow();
    });

    it("should handle play when not initialized", async () => {
      await expect(service.play()).resolves.not.toThrow();
    });

    it("should handle pause when not initialized", async () => {
      await expect(service.pause()).resolves.not.toThrow();
    });

    it("should handle seek when not initialized", async () => {
      await expect(service.seek(100000)).resolves.not.toThrow();
    });
  });
});
