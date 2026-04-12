import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { downloadCacheService, getSupportedVoices } from "@/src/services";
import { useAudioStore, useSystemStore, useUserStore } from "@/src/store";
import type { VoiceId } from "@/src/types";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";
import { PRIVACY_POLICY_URL, TERMS_AND_CONDITIONS_URL } from "@/src/features/trust";
import { resolveAccountEntryRoute } from "@/src/features/auth";

interface VoiceOptionConfig {
  id: VoiceId;
  label: string;
  description: string;
  isPremium: boolean;
  sampleAsset: number | null;
}

type ExpoAudioModule = typeof import("expo-audio");
type AudioPlayer = import("expo-audio").AudioPlayer;
type PlayerSubscription = { remove: () => void };
type PreviewStopReason =
  | "toggle-stop"
  | "replace-preview"
  | "playback-error"
  | "playback-finished"
  | "route-blur"
  | "unmount";
type PreviewPlaybackPhase = "idle" | "starting" | "playing";

interface VoicePreviewPlaybackState {
  phase: PreviewPlaybackPhase;
  voiceId: VoiceId | null;
  showLoading: boolean;
}

const EXPO_AUDIO_UNAVAILABLE_PREFIX = "expo-audio native module is unavailable in this app binary.";
const PREVIEW_LOADING_VISIBILITY_DELAY_MS = 160;
const idlePreviewPlaybackState: VoicePreviewPlaybackState = {
  phase: "idle",
  voiceId: null,
  showLoading: false,
};

interface LoadedExpoAudioModule {
  module: ExpoAudioModule | null;
  reason?: string;
}

const premiumVoices: VoiceId[] = ["Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"];
const PREVIEW_UNAVAILABLE_MESSAGE =
  "Voice preview isn't available in this app build yet. Rebuild the native app to include expo-audio support.";
const PREVIEW_PLAYBACK_FAILED_MESSAGE = "Couldn't play this voice preview right now. Please try again.";
const SETTINGS_PAYWALL_ROUTE = "/(modals)/paywall";
const logger = createClientLogger("settings-screen");

async function openExternalUrl(url: string, label: string): Promise<void> {
  const supported = await Linking.canOpenURL(url);
  if (!supported) {
    throw new Error(`Couldn't open ${label} link.`);
  }

  await Linking.openURL(url);
}

function getVoicePreviewSampleAsset(voiceId: VoiceId): number | null {
  switch (voiceId) {
    case "Puck":
      return require("../../assets/audio/puck.wav");
    case "Kore":
      return require("../../assets/audio/kore.wav");
    case "Iapetus":
      return require("../../assets/audio/lapetus.wav");
    case "Sulafat":
      return require("../../assets/audio/sulafat.wav");
    case "Umbriel":
      return require("../../assets/audio/umbriel.wav");
    case "Laomedeia":
      return require("../../assets/audio/Laomedeia.wav");
    case "Leda":
      return require("../../assets/audio/leda.wav");
    case "Pulcherrima":
      return require("../../assets/audio/pulcherrima.wav");
    case "Zephyr":
      return require("../../assets/audio/zephyr.wav");
    default:
      return null;
  }
}

function isExpoAudioUnavailableError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const normalized = error.message.toLowerCase();
  return normalized.includes("expoaudio") || normalized.includes("expo-audio native module") || normalized.includes("cannot find native module");
}

function toVoicePreviewErrorMessage(error: unknown): string {
  if (isExpoAudioUnavailableError(error)) {
    return PREVIEW_UNAVAILABLE_MESSAGE;
  }

  return PREVIEW_PLAYBACK_FAILED_MESSAGE;
}

function isPremiumVoice(voiceId: VoiceId): boolean {
  return premiumVoices.includes(voiceId);
}

const voiceOptions: VoiceOptionConfig[] = getSupportedVoices().map((voice) => {
  const isPremium = premiumVoices.includes(voice);
  return {
    id: voice,
    label: voice,
    description: isPremium ? "Premium narration profile." : "Standard narration profile.",
    isPremium,
    sampleAsset: getVoicePreviewSampleAsset(voice),
  };
});

function loadExpoAudioModule(): LoadedExpoAudioModule {
  try {
    const module = require("expo-audio") as ExpoAudioModule;
    if (!module.createAudioPlayer || !module.setAudioModeAsync) {
      return {
        module: null,
        reason: `${EXPO_AUDIO_UNAVAILABLE_PREFIX} Audio APIs are not available in this runtime.`,
      };
    }

    return {
      module,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown load error.";
    return {
      module: null,
      reason: `${EXPO_AUDIO_UNAVAILABLE_PREFIX} ${detail}`,
    };
  }
}

function detachPreviewPlayer(
  playerRef: { current: AudioPlayer | null },
  subscriptionRef: { current: PlayerSubscription | null }
): { player: AudioPlayer | null; subscription: PlayerSubscription | null } {
  const player = playerRef.current;
  const subscription = subscriptionRef.current;
  playerRef.current = null;
  subscriptionRef.current = null;
  return { player, subscription };
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const selectedVoice = useUserStore((state) => state.voicePreference);
  const setVoicePreference = useUserStore((state) => state.setVoicePreference);
  const blockBadLanguageEnabled = useUserStore((state) => state.blockBadLanguageEnabled);
  const setBlockBadLanguageEnabled = useUserStore((state) => state.setBlockBadLanguageEnabled);
  const playbackSpeed = useAudioStore((state) => state.playbackSpeed);
  const setPlaybackSpeed = useAudioStore((state) => state.setPlaybackSpeed);
  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const themePreference = useSystemStore((state) => state.themePreference);
  const setThemePreference = useSystemStore((state) => state.setThemePreference);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountEntryRoute = resolveAccountEntryRoute(accountTabEnabled);
  const isPremiumUser = useUserStore((state) => state.profile?.planTier === "pro");
  const monetizationPlanIsPro = useUserStore((state) => state.monetization?.planTier === "pro");
  const monetizationHasProAccess = useUserStore((state) => state.monetization?.entitlements?.proAccess === "active");
  const profileRole = useUserStore((state) => state.profile?.role ?? "user");
  const hasProAccess =
    isPremiumUser ||
    monetizationPlanIsPro ||
    monetizationHasProAccess ||
    profileRole === "admin" ||
    profileRole === "owner";

  const [previewPlayback, setPreviewPlayback] = useState<VoicePreviewPlaybackState>(idlePreviewPlaybackState);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isClearingDownloads, setIsClearingDownloads] = useState(false);
  const previewPlayerRef = useRef<AudioPlayer | null>(null);
  const previewStatusSubscriptionRef = useRef<PlayerSubscription | null>(null);
  const previewLifecycleIdRef = useRef(0);
  const previewPlaybackRef = useRef<VoicePreviewPlaybackState>(idlePreviewPlaybackState);
  const previewLoadingDelayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPreviewLoadingDelayTimeout = useCallback((): void => {
    if (previewLoadingDelayTimeoutRef.current !== null) {
      clearTimeout(previewLoadingDelayTimeoutRef.current);
      previewLoadingDelayTimeoutRef.current = null;
    }
  }, []);

  const setPreviewPlaybackState = useCallback((nextState: VoicePreviewPlaybackState): void => {
    previewPlaybackRef.current = nextState;
    setPreviewPlayback(nextState);
  }, []);

  const resetPreviewPlaybackState = useCallback((): void => {
    clearPreviewLoadingDelayTimeout();
    setPreviewPlaybackState(idlePreviewPlaybackState);
  }, [clearPreviewLoadingDelayTimeout, setPreviewPlaybackState]);

  const beginPreviewPlaybackStart = useCallback(
    (voiceId: VoiceId, lifecycleId: number): void => {
      clearPreviewLoadingDelayTimeout();
      setPreviewPlaybackState({
        phase: "starting",
        voiceId,
        showLoading: false,
      });

      previewLoadingDelayTimeoutRef.current = setTimeout(() => {
        if (previewLifecycleIdRef.current !== lifecycleId) {
          return;
        }

        const currentPlayback = previewPlaybackRef.current;
        if (currentPlayback.phase !== "starting" || currentPlayback.voiceId !== voiceId || currentPlayback.showLoading) {
          return;
        }

        setPreviewPlaybackState({
          phase: "starting",
          voiceId,
          showLoading: true,
        });
      }, PREVIEW_LOADING_VISIBILITY_DELAY_MS);
    },
    [clearPreviewLoadingDelayTimeout, setPreviewPlaybackState]
  );

  const setPreviewPlaybackPlaying = useCallback(
    (voiceId: VoiceId): void => {
      clearPreviewLoadingDelayTimeout();
      setPreviewPlaybackState({
        phase: "playing",
        voiceId,
        showLoading: false,
      });
    },
    [clearPreviewLoadingDelayTimeout, setPreviewPlaybackState]
  );

  const cleanupPreviewResources = useCallback(async (reason: string, metadata?: Record<string, unknown>): Promise<void> => {
    const { player, subscription } = detachPreviewPlayer(previewPlayerRef, previewStatusSubscriptionRef);
    logger.debug("settings.voice-preview.cleanup", {
      reason,
      hasPlayer: player !== null,
      hasSubscription: subscription !== null,
      ...metadata,
    });

    if (subscription) {
      subscription.remove();
    }

    if (!player) {
      return;
    }

    try {
      if (player.playing) {
        player.pause();
      }
    } catch (error) {
      logger.warn("settings.voice-preview.pause-failed", {
        reason,
        ...metadata,
        error: error instanceof Error ? error.message : "Unknown pause error",
      });
    }

    try {
      const isLoaded = player.currentStatus.isLoaded;
      const currentTime = player.currentStatus.currentTime;
      if (isLoaded) {
        if (currentTime > 0) {
          await player.seekTo(0);
        }
      }
    } catch (error) {
      logger.warn("settings.voice-preview.seek-failed", {
        reason,
        ...metadata,
        error: error instanceof Error ? error.message : "Unknown seek error",
      });
    }

    try {
      player.remove();
    } catch (error) {
      logger.warn("settings.voice-preview.remove-failed", {
        reason,
        ...metadata,
        error: error instanceof Error ? error.message : "Unknown remove error",
      });
    }
  }, []);

  const stopVoicePreview = useCallback(
    async (reason: PreviewStopReason): Promise<void> => {
      const lifecycleId = ++previewLifecycleIdRef.current;
      const currentPlayback = previewPlaybackRef.current;
      logger.debug("settings.voice-preview.stop-request", {
        reason,
        lifecycleId,
        phase: currentPlayback.phase,
        voiceId: currentPlayback.voiceId,
        showLoading: currentPlayback.showLoading,
      });
      resetPreviewPlaybackState();
      await cleanupPreviewResources("stop-request", { reason, lifecycleId });
    },
    [cleanupPreviewResources, resetPreviewPlaybackState]
  );

  useEffect(() => {
    return () => {
      void stopVoicePreview("unmount");
    };
  }, [stopVoicePreview]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        void stopVoicePreview("route-blur");
      };
    }, [stopVoicePreview])
  );

  useEffect(() => {
    return () => {
      clearPreviewLoadingDelayTimeout();
    };
  }, [clearPreviewLoadingDelayTimeout]);

  useEffect(() => {
    if (!hasProAccess && isPremiumVoice(selectedVoice)) {
      setVoicePreference("Puck");
    }
  }, [hasProAccess, selectedVoice, setVoicePreference]);

  const handleVoiceSelectionPress = useCallback(
    (voiceOption: VoiceOptionConfig) => {
      if (voiceOption.isPremium && !hasProAccess) {
        if (isAnonymous) {
          router.push(accountEntryRoute as never);
          return;
        }

        router.push(SETTINGS_PAYWALL_ROUTE as never);
        return;
      }

      setPreviewError(null);
      setVoicePreference(voiceOption.id);
    },
    [accountEntryRoute, hasProAccess, isAnonymous, setVoicePreference]
  );

  const handleVoicePreviewPress = useCallback(async (voiceOption: VoiceOptionConfig) => {
    const currentPlayback = previewPlaybackRef.current;
    logger.debug("settings.voice-preview.press", {
      voiceId: voiceOption.id,
      phase: currentPlayback.phase,
      currentVoiceId: currentPlayback.voiceId,
      showLoading: currentPlayback.showLoading,
    });

    setPreviewError(null);
    if (voiceOption.sampleAsset === null) {
      logger.warn("settings.voice-preview.sample-missing", { voiceId: voiceOption.id });
      setPreviewError(`Preview unavailable for ${voiceOption.label}.`);
      return;
    }

    if (currentPlayback.voiceId === voiceOption.id && currentPlayback.phase !== "idle") {
      await stopVoicePreview("toggle-stop");
      return;
    }

    if (currentPlayback.phase !== "idle" || previewPlayerRef.current !== null) {
      await stopVoicePreview("replace-preview");
    }

    const lifecycleId = ++previewLifecycleIdRef.current;
    beginPreviewPlaybackStart(voiceOption.id, lifecycleId);

    const loaded = loadExpoAudioModule();
    if (!loaded.module) {
      logger.warn("settings.voice-preview.audio-module-unavailable", {
        voiceId: voiceOption.id,
        lifecycleId,
        reason: loaded.reason ?? "Unknown expo-audio module load failure.",
      });
      setPreviewError(PREVIEW_UNAVAILABLE_MESSAGE);
      resetPreviewPlaybackState();
      return;
    }

    logger.debug("settings.voice-preview.audio-module-ready", {
      voiceId: voiceOption.id,
      lifecycleId,
    });

    try {
      await loaded.module.setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
        interruptionMode: "duckOthers",
      });

      if (previewLifecycleIdRef.current !== lifecycleId) {
        logger.debug("settings.voice-preview.load-cancelled", {
          voiceId: voiceOption.id,
          lifecycleId,
          latestLifecycleId: previewLifecycleIdRef.current,
          phase: "set-audio-mode",
        });
        return;
      }

      const player = loaded.module.createAudioPlayer(voiceOption.sampleAsset, { updateInterval: 100 });
      const statusSubscription = player.addListener("playbackStatusUpdate", (status) => {
        if (status.didJustFinish) {
          logger.debug("settings.voice-preview.playback-finished", {
            voiceId: voiceOption.id,
            lifecycleId,
          });

          if (previewLifecycleIdRef.current !== lifecycleId) {
            return;
          }

          void stopVoicePreview("playback-finished");
        }
      });

      if (previewLifecycleIdRef.current !== lifecycleId) {
        statusSubscription.remove();
        player.remove();
        logger.debug("settings.voice-preview.load-cancelled", {
          voiceId: voiceOption.id,
          lifecycleId,
          latestLifecycleId: previewLifecycleIdRef.current,
          phase: "before-play",
        });
        return;
      }

      previewPlayerRef.current = player;
      previewStatusSubscriptionRef.current = statusSubscription;
      setPreviewPlaybackPlaying(voiceOption.id);
      player.play();
      logger.debug("settings.voice-preview.load-success", {
        voiceId: voiceOption.id,
        lifecycleId,
      });
    } catch (error) {
      logger.error("settings.voice-preview.load-failure", error, {
        voiceId: voiceOption.id,
        lifecycleId,
      });

      if (previewLifecycleIdRef.current !== lifecycleId) {
        return;
      }

      setPreviewError(toVoicePreviewErrorMessage(error));
      await stopVoicePreview("playback-error");
    }
  }, [beginPreviewPlaybackStart, resetPreviewPlaybackState, setPreviewPlaybackPlaying, stopVoicePreview]);

  const handleClearAllDownloadsPress = useCallback(() => {
    if (isClearingDownloads) {
      return;
    }

    Alert.alert("Clear all downloads?", "This removes cached .mp3 and .wav files from this device.", [
      {
        style: "cancel",
        text: "Cancel",
      },
      {
        style: "destructive",
        text: "Clear Downloads",
        onPress: () => {
          setIsClearingDownloads(true);
          void downloadCacheService
            .clearLocalCache()
            .then((removedCount) => {
              const fileLabel = removedCount === 1 ? "file" : "files";
              Alert.alert("Downloads cleared", `Removed ${removedCount} audio ${fileLabel} from local storage.`);
            })
            .catch((error: unknown) => {
              const message = error instanceof Error ? error.message : "Could not clear downloads right now.";
              Alert.alert("Clear downloads failed", message);
            })
            .finally(() => {
              setIsClearingDownloads(false);
            });
        },
      },
    ]);
  }, [isClearingDownloads]);

  const handleOpenReportIssue = useCallback(() => {
    logger.info("settings.report-issue.tap", {
      isAnonymous,
      hasUserId: Boolean(userId),
    });
    router.push("/(modals)/report-issue?source=settings" as never);
  }, [isAnonymous, userId]);

  const handleBlockBadLanguageToggle = useCallback(() => {
    const nextValue = !blockBadLanguageEnabled;
    logger.info("settings.bad-language-filter.toggled", {
      from: blockBadLanguageEnabled,
      to: nextValue,
    });
    setBlockBadLanguageEnabled(nextValue);
  }, [blockBadLanguageEnabled, setBlockBadLanguageEnabled]);

  const handleBlockBadLanguageSwitchChange = useCallback(
    (nextValue: boolean) => {
      logger.info("settings.bad-language-filter.switched", {
        from: blockBadLanguageEnabled,
        to: nextValue,
      });
      setBlockBadLanguageEnabled(nextValue);
    },
    [blockBadLanguageEnabled, setBlockBadLanguageEnabled]
  );

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.contentContainer, { paddingTop: 0, paddingBottom: insets.bottom + spacing.xxxl }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
    >
      <SettingsHero ui={ui} insets={insets} />

      <QuickAccessSection
        ui={ui}
        styles={styles}
        palette={palette}
        blockBadLanguageEnabled={blockBadLanguageEnabled}
        handleBlockBadLanguageToggle={handleBlockBadLanguageToggle}
        handleBlockBadLanguageSwitchChange={handleBlockBadLanguageSwitchChange}
        handleOpenReportIssue={handleOpenReportIssue}
      />

      <PlaybackSection
        ui={ui}
        styles={styles}
        playbackSpeed={playbackSpeed}
        setPlaybackSpeed={setPlaybackSpeed}
      />

      <VoiceSettingsSection
        ui={ui}
        styles={styles}
        isAnonymous={isAnonymous}
        hasProAccess={hasProAccess}
        selectedVoice={selectedVoice}
        previewPlayback={previewPlayback}
        previewError={previewError}
        handleVoiceSelectionPress={handleVoiceSelectionPress}
        handleVoicePreviewPress={handleVoicePreviewPress}
      />

      <TrustLegalSection ui={ui} />

      <StorageSection
        ui={ui}
        styles={styles}
        isClearingDownloads={isClearingDownloads}
        handleClearAllDownloadsPress={handleClearAllDownloadsPress}
      />
    </ScrollView>
  );
}

function SettingsHero({ ui, insets }: { ui: any; insets: any }) {
  return (
    <View style={[ui.headingContainer, { paddingTop: insets.top + spacing.sm, marginBottom: spacing.md }]}>
      <Text style={ui.headingTitle} selectable>
        Sound & Membership
      </Text>
      <Text style={ui.headingSubtitle}>Choose your narration voice and manage your account.</Text>
    </View>
  );
}

function QuickAccessSection({
  ui,
  styles,
  palette,
  blockBadLanguageEnabled,
  handleBlockBadLanguageToggle,
  handleBlockBadLanguageSwitchChange,
  handleOpenReportIssue,
}: {
  ui: any;
  styles: any;
  palette: AppPalette;
  blockBadLanguageEnabled: boolean;
  handleBlockBadLanguageToggle: () => void;
  handleBlockBadLanguageSwitchChange: (val: boolean) => void;
  handleOpenReportIssue: () => void;
}) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Quick Access</Text>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: blockBadLanguageEnabled }}
        style={[styles.badLanguageToggleRow, blockBadLanguageEnabled ? styles.badLanguageToggleRowActive : null, { marginTop: 0, marginBottom: spacing.md }]}
        onPress={handleBlockBadLanguageToggle}
      >
        <View style={styles.badLanguageToggleTextWrap}>
          <Text style={styles.badLanguageToggleTitle}>Block bad language</Text>
          <Text style={styles.badLanguageToggleStatus}>{blockBadLanguageEnabled ? "On" : "Off"}</Text>
        </View>
        <Switch
          value={blockBadLanguageEnabled}
          onValueChange={handleBlockBadLanguageSwitchChange}
          trackColor={{ false: palette.border, true: palette.accent }}
          thumbColor={blockBadLanguageEnabled ? "#000000" : "#f4f3f4"}
        />
      </Pressable>
      <Pressable style={ui.secondaryButton} onPress={handleOpenReportIssue}>
        <Text style={ui.secondaryButtonText}>Report an Issue</Text>
      </Pressable>
    </View>
  );
}

function PlaybackSection({
  ui,
  styles,
  playbackSpeed,
  setPlaybackSpeed,
}: {
  ui: any;
  styles: any;
  playbackSpeed: number;
  setPlaybackSpeed: (speed: number) => void;
}) {
  const speeds = [0.8, 1.0, 1.25, 1.5, 2.0];
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Playback Settings</Text>
      <Text style={ui.bodyText}>Select your default playback speed.</Text>
      <View style={styles.playbackSpeedContainer}>
        {speeds.map((speed) => {
          const isSelected = playbackSpeed === speed;
          return (
            <Pressable
              key={speed}
              style={[styles.speedOption, isSelected ? styles.speedOptionSelected : null]}
              onPress={() => setPlaybackSpeed(speed)}
            >
              <Text style={[styles.speedOptionText, isSelected ? styles.speedOptionTextSelected : null]}>
                {speed}x
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function VoiceSettingsSection({
  ui,
  styles,
  isAnonymous,
  hasProAccess,
  selectedVoice,
  previewPlayback,
  previewError,
  handleVoiceSelectionPress,
  handleVoicePreviewPress,
}: {
  ui: any;
  styles: any;
  isAnonymous: boolean;
  hasProAccess: boolean;
  selectedVoice: VoiceId;
  previewPlayback: VoicePreviewPlaybackState;
  previewError: string | null;
  handleVoiceSelectionPress: (voice: VoiceOptionConfig) => void;
  handleVoicePreviewPress: (voice: VoiceOptionConfig) => Promise<void>;
}) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Voice Settings For New Generations</Text>
      <Text style={ui.bodyText}>
        Select the voice used when you generate new episodes. Note: This does not affect playback of existing episodes in your library or hot stories.
      </Text>
      <Text style={ui.bodyText}>
        {isAnonymous
          ? "Pro voices are included with Premium. Sign in to upgrade and unlock them."
          : !hasProAccess
            ? "Pro voices are included with Premium. Tap a Pro voice to upgrade."
            : "Tap Play to hear a sample."}
      </Text>
      {voiceOptions.map((voice) => {
        const isSelected = voice.id === selectedVoice;
        const isPreviewStarting = previewPlayback.phase === "starting" && previewPlayback.voiceId === voice.id;
        const isPreviewLoading = isPreviewStarting && previewPlayback.showLoading;
        const isPreviewActive = previewPlayback.phase === "playing" && previewPlayback.voiceId === voice.id;
        const isCurrentPreviewVoice = isPreviewStarting || isPreviewActive;
        const isLockedForUser = !hasProAccess && voice.isPremium;
        const isPreviewDisabled = voice.sampleAsset === null;
        const previewButtonLabel = isPreviewLoading ? "Loading..." : isCurrentPreviewVoice ? "Stop" : "Play";
        const lockedVoiceActionCopy = isAnonymous
          ? "Sign in to upgrade and unlock this voice."
          : "Upgrade to Premium to unlock this voice.";
        const lockedVoiceHintCopy = `Pro-only voice. ${lockedVoiceActionCopy}`;
        const voiceSelectionAccessibilityLabel = isLockedForUser
          ? `${voice.label} voice. Pro only. ${lockedVoiceActionCopy}`
          : `${voice.label} voice`;
        const voiceSelectionAccessibilityHint = isLockedForUser
          ? isAnonymous
            ? "Opens account or settings options so you can sign in and upgrade."
            : "Opens the Premium upgrade screen."
          : "Select this voice for new generations.";
        return (
          <View
            key={voice.id}
            style={[
              styles.voiceOption,
              isSelected ? styles.voiceOptionSelected : null,
              isLockedForUser ? styles.voiceOptionLocked : null,
            ]}
          >
            <View style={styles.voiceRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={voiceSelectionAccessibilityLabel}
                accessibilityHint={voiceSelectionAccessibilityHint}
                onPress={() => handleVoiceSelectionPress(voice)}
                style={[styles.voiceSelectArea, isLockedForUser ? styles.voiceSelectAreaDisabled : null]}
              >
                <View
                  style={[
                    styles.selectionIndicator,
                    isSelected ? styles.selectionIndicatorSelected : null,
                    isLockedForUser ? styles.selectionIndicatorLocked : null,
                  ]}
                />
                <View style={styles.voiceTextBlock}>
                  <View style={styles.voiceHeader}>
                    <Text style={[styles.voiceLabel, isSelected ? styles.voiceLabelSelected : null]}>{voice.label}</Text>
                    <View style={styles.voiceBadges}>{voice.isPremium ? <Text style={styles.premiumChip}>PRO</Text> : null}</View>
                  </View>
                  <Text style={styles.voiceDescription}>{voice.description}</Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${previewButtonLabel} ${voice.label} preview`}
                style={[
                  styles.previewControlButton,
                  isCurrentPreviewVoice ? styles.previewControlButtonActive : null,
                  isPreviewDisabled ? styles.previewControlButtonDisabled : null,
                ]}
                onPress={() => {
                  void handleVoicePreviewPress(voice);
                }}
                disabled={isPreviewDisabled}
              >
                <Text
                  style={[
                    styles.previewControlButtonText,
                    isCurrentPreviewVoice ? styles.previewControlButtonTextActive : null,
                    isPreviewDisabled ? styles.previewControlButtonTextDisabled : null,
                  ]}
                >
                  {previewButtonLabel}
                </Text>
              </Pressable>
            </View>
            {isLockedForUser ? (
              <Text style={styles.lockedVoiceHint}>
                {lockedVoiceHintCopy}
              </Text>
            ) : null}
          </View>
        );
      })}
      {previewError ? <Text style={styles.voicePreviewError}>{previewError}</Text> : null}
    </View>
  );
}

function TrustLegalSection({ ui }: { ui: any }) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Trust & Legal</Text>
      <Pressable
        style={ui.secondaryButton}
        onPress={() => {
          void openExternalUrl(PRIVACY_POLICY_URL, "Privacy Policy").catch((error: unknown) => {
            const message = error instanceof Error ? error.message : "Could not open Privacy Policy link.";
            Alert.alert("Unable to open link", message);
          });
        }}
      >
        <Text style={ui.secondaryButtonText}>Open Privacy Policy</Text>
      </Pressable>
      <Pressable
        style={ui.secondaryButton}
        onPress={() => {
          void openExternalUrl(TERMS_AND_CONDITIONS_URL, "Terms & Conditions").catch((error: unknown) => {
            const message = error instanceof Error ? error.message : "Could not open Terms link.";
            Alert.alert("Unable to open link", message);
          });
        }}
      >
        <Text style={ui.secondaryButtonText}>Open Terms & Conditions</Text>
      </Pressable>
    </View>
  );
}

function StorageSection({
  ui,
  styles,
  isClearingDownloads,
  handleClearAllDownloadsPress,
}: {
  ui: any;
  styles: any;
  isClearingDownloads: boolean;
  handleClearAllDownloadsPress: () => void;
}) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Storage</Text>
      <Text style={ui.bodyText}>Remove downloaded audio files from your local device storage.</Text>
      <Pressable
        style={[ui.secondaryButton, isClearingDownloads ? styles.clearDownloadsButtonDisabled : null]}
        onPress={handleClearAllDownloadsPress}
        disabled={isClearingDownloads}
      >
        <Text style={ui.secondaryButtonText}>{isClearingDownloads ? "Clearing Downloads..." : "Clear All Downloads"}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    playbackSpeedContainer: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    speedOption: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 40,
      minWidth: 60,
      paddingHorizontal: spacing.sm,
    },
    speedOptionSelected: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    speedOptionText: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "600",
    },
    speedOptionTextSelected: {
      color: palette.accent,
    },


    voiceOption: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 18,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.md,
    },
    voiceOptionSelected: {
      borderColor: palette.accent,
    },
    voiceOptionLocked: {
      borderColor: palette.warning,
      opacity: 0.72,
    },
    voiceRow: {
      alignItems: "center",
      columnGap: spacing.sm,
      flexDirection: "row",
    },
    voiceSelectArea: {
      alignItems: "center",
      columnGap: spacing.sm,
      flex: 1,
      flexDirection: "row",
    },
    voiceSelectAreaDisabled: {
      opacity: 0.9,
    },
    selectionIndicator: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 2,
      height: 18,
      width: 18,
    },
    selectionIndicatorSelected: {
      backgroundColor: palette.accent,
      borderColor: palette.accent,
    },
    selectionIndicatorLocked: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.textMuted,
    },
    voiceTextBlock: {
      flex: 1,
    },
    voiceHeader: {
      alignItems: "flex-start",
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: spacing.sm,
      rowGap: spacing.xxs,
    },
    voiceBadges: {
      alignItems: "center",
      columnGap: spacing.xs,
      flexDirection: "row",
      flexShrink: 1,
      flexWrap: "wrap",
      rowGap: spacing.xxs,
    },
    voiceLabel: {
      color: palette.textPrimary,
      flexShrink: 1,
      fontSize: 20,
      fontWeight: "800",
      minWidth: 0,
    },
    voiceLabelSelected: {
      color: palette.accent,
    },
    voiceDescription: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 21,
      marginTop: spacing.xxs,
    },
    premiumChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.accent,
      fontSize: 12,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    previewControlButton: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 40,
      minWidth: 74,
      paddingHorizontal: spacing.md,
    },
    previewControlButtonActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    previewControlButtonDisabled: {
      backgroundColor: palette.surfaceElevated,
      opacity: 0.55,
    },
    previewControlButtonText: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    previewControlButtonTextActive: {
      color: palette.accent,
    },
    previewControlButtonTextDisabled: {
      color: palette.textMuted,
    },
    lockedVoiceHint: {
      color: palette.textMuted,
      fontSize: 12,
      marginTop: spacing.sm,
    },
    voicePreviewError: {
      color: palette.danger,
      fontSize: 13,
      marginTop: spacing.xs,
    },
    badLanguageToggleRow: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 14,
      borderWidth: 1,
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    badLanguageToggleRowActive: {
      borderColor: palette.accent,
    },
    badLanguageToggleTextWrap: {
      flex: 1,
      marginRight: spacing.sm,
    },
    badLanguageToggleTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
    },
    badLanguageToggleStatus: {
      color: palette.textMuted,
      fontSize: 12,
      marginTop: spacing.xxs,
      textTransform: "uppercase",
    },
    clearDownloadsButtonDisabled: {
      opacity: 0.65,
    },
  });
