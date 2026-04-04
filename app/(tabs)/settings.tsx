import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { AdminService, getSupportedVoices } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import type { VoiceId } from "@/src/types";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";
import { PRIVACY_POLICY_URL, TERMS_AND_CONDITIONS_URL } from "@/src/features/trust";
import { isAccountTabAvailable, resolveAccountEntryRoute } from "@/src/features/auth";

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

const premiumVoices: VoiceId[] = ["Kore", "Lapetus", "Sulafat", "Umbriel"];
const PREVIEW_UNAVAILABLE_MESSAGE =
  "Voice preview isn't available in this app build yet. Rebuild the native app to include expo-audio support.";
const PREVIEW_PLAYBACK_FAILED_MESSAGE = "Couldn't play this voice preview right now. Please try again.";
const logger = createClientLogger("settings-screen");
const adminService = new AdminService();
const CURATION_REQUIRED_PICK_COUNT = 5 as const;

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
    case "Lapetus":
      return require("../../assets/audio/lapetus.wav");
    case "Sulafat":
      return require("../../assets/audio/sulafat.wav");
    case "Umbriel":
      return require("../../assets/audio/umbriel.wav");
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
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountRouteAvailable = isAccountTabAvailable(accountTabEnabled);
  const accountRoute = resolveAccountEntryRoute(accountTabEnabled);
  const accountPrimaryActionLabel = accountRouteAvailable ? "Sign In" : "Open Settings";
  const accountSecondaryActionLabel = accountRouteAvailable ? "Create Account" : "Open Settings";
  const accountManageActionLabel = accountRouteAvailable ? "Open Account" : "Open Settings";
  const isPremiumUser = useUserStore((state) => state.profile?.planTier === "pro");
  const profileRole = useUserStore((state) => state.profile?.role ?? "user");
  const isAdminUser = profileRole === "admin" || profileRole === "owner";

  const [previewPlayback, setPreviewPlayback] = useState<VoicePreviewPlaybackState>(idlePreviewPlaybackState);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [adminStatusMessage, setAdminStatusMessage] = useState<string | null>(null);
  const [adminWorking, setAdminWorking] = useState(false);
  const [curationDryRun, setCurationDryRun] = useState(true);
  const [curationRunId, setCurationRunId] = useState("");
  const [pick1Title, setPick1Title] = useState("");
  const [pick1Subreddit, setPick1Subreddit] = useState("");
  const [pick1Reason, setPick1Reason] = useState("");
  const [pick2Title, setPick2Title] = useState("");
  const [pick2Subreddit, setPick2Subreddit] = useState("");
  const [pick2Reason, setPick2Reason] = useState("");
  const [pick3Title, setPick3Title] = useState("");
  const [pick3Subreddit, setPick3Subreddit] = useState("");
  const [pick3Reason, setPick3Reason] = useState("");
  const [pick4Title, setPick4Title] = useState("");
  const [pick4Subreddit, setPick4Subreddit] = useState("");
  const [pick4Reason, setPick4Reason] = useState("");
  const [pick5Title, setPick5Title] = useState("");
  const [pick5Subreddit, setPick5Subreddit] = useState("");
  const [pick5Reason, setPick5Reason] = useState("");
  const [requestedVoiceVariantGenerationEnabled, setRequestedVoiceVariantGenerationEnabled] = useState(false);
  const [storageProbeEnabled, setStorageProbeEnabled] = useState(false);
  const [adminSessionDiagnosticsEnabled, setAdminSessionDiagnosticsEnabled] = useState(false);
  const [freePostCharCap, setFreePostCharCap] = useState("20000");
  const [proPostCharCap, setProPostCharCap] = useState("2147483647");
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
      if (player.currentStatus.isLoaded && player.currentStatus.currentTime > 0) {
        await player.seekTo(0);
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

  const hasProAccess = isPremiumUser || isAdminUser;

  useEffect(() => {
    if (!hasProAccess && isPremiumVoice(selectedVoice)) {
      setVoicePreference("Puck");
    }
  }, [hasProAccess, selectedVoice, setVoicePreference]);

  const runAdminAction = useCallback(
    async (action: () => Promise<string>) => {
      if (!isAdminUser) {
        return;
      }

      setAdminWorking(true);
      try {
        const message = await action();
        setAdminStatusMessage(message);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Admin action failed.";
        setAdminStatusMessage(message);
        Alert.alert("Admin action failed", message);
      } finally {
        setAdminWorking(false);
      }
    },
    [isAdminUser]
  );

  const handleAdminRunCurationNow = useCallback(() => {
    void runAdminAction(async () => {
      const result = await adminService.executeAdminAction(
        async () => adminService.runCurationNow(curationDryRun),
        (response) => `${curationDryRun ? "Dry" : "Live"} curation run created: ${response.runId}`
      );
      if (result.succeeded) {
        const matchedRunId = /([0-9a-fA-F-]{36})/.exec(result.message);
        if (matchedRunId?.[1]) {
          setCurationRunId(matchedRunId[1]);
        }
      }
      return result.message;
    });
  }, [curationDryRun, runAdminAction]);

  const handleAdminPublishCurationPicks = useCallback(() => {
    void runAdminAction(async () => {
      const result = await adminService.executeAdminAction(
        async () =>
          adminService.publishCurationPicks(curationRunId, [
            { rank: 1, title: pick1Title, subreddit: pick1Subreddit, reason: pick1Reason },
            { rank: 2, title: pick2Title, subreddit: pick2Subreddit, reason: pick2Reason },
            { rank: 3, title: pick3Title, subreddit: pick3Subreddit, reason: pick3Reason },
            { rank: 4, title: pick4Title, subreddit: pick4Subreddit, reason: pick4Reason },
            { rank: 5, title: pick5Title, subreddit: pick5Subreddit, reason: pick5Reason },
          ]),
        () => `Published ${CURATION_REQUIRED_PICK_COUNT} ranked curation picks.`
      );
      return result.message;
    });
  }, [
    curationRunId,
    pick1Reason,
    pick1Subreddit,
    pick1Title,
    pick2Reason,
    pick2Subreddit,
    pick2Title,
    pick3Reason,
    pick3Subreddit,
    pick3Title,
    pick4Reason,
    pick4Subreddit,
    pick4Title,
    pick5Reason,
    pick5Subreddit,
    pick5Title,
    runAdminAction,
  ]);

  const handleSaveReliabilityRollouts = useCallback(() => {
    void runAdminAction(async () => {
      const result = await adminService.executeAdminAction(
        async () =>
          adminService.saveRolloutSettings({
            requestedVoiceVariantGenerationEnabled,
            storageProbeEnabled,
            sessionDiagnosticsEnabled: adminSessionDiagnosticsEnabled,
          }),
        () => "Reliability rollout settings updated."
      );
      return result.message;
    });
  }, [
    adminSessionDiagnosticsEnabled,
    requestedVoiceVariantGenerationEnabled,
    runAdminAction,
    storageProbeEnabled,
  ]);

  const handleSaveVoiceCacheSafety = useCallback(() => {
    void runAdminAction(async () => {
      const parsedFreeCap = Number.parseInt(freePostCharCap, 10);
      const parsedProCap = Number.parseInt(proPostCharCap, 10);
      const result = await adminService.executeAdminAction(
        async () =>
          adminService.saveVoiceCacheSafety({
            freePostCharCap: parsedFreeCap,
            proPostCharCap: parsedProCap,
          }),
        () => "Voice cache safety thresholds updated."
      );
      if (result.succeeded) {
        setFreePostCharCap(String(parsedFreeCap));
        setProPostCharCap(String(parsedProCap));
      }
      return result.message;
    });
  }, [freePostCharCap, proPostCharCap, runAdminAction]);

  const handleVoiceSelectionPress = useCallback(
    (voiceOption: VoiceOptionConfig) => {
      if (isAnonymous && voiceOption.isPremium) {
        return;
      }

      setPreviewError(null);
      setVoicePreference(voiceOption.id);
    },
    [isAnonymous, setVoicePreference]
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

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xxxl }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle} selectable>
          Sound & Membership
        </Text>
        <Text style={ui.heroSubtitle}>Choose your narration voice and manage your account.</Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Account</Text>
        {isAnonymous ? (
          <>
            <Text style={ui.bodyText}>Sign in or create an account to unlock Pro voices and sync your preferences.</Text>
            <View style={styles.accountActionRow}>
              <Pressable
                style={[ui.primaryButton, styles.accountActionButton]}
                onPress={() => {
                  router.push(accountRoute);
                }}
              >
                <Text style={ui.primaryButtonText}>{accountPrimaryActionLabel}</Text>
              </Pressable>
              <Pressable
                style={[ui.secondaryButton, styles.accountActionButton, styles.accountSecondaryButton]}
                onPress={() => {
                  router.push(accountRoute);
                }}
              >
                <Text style={ui.secondaryButtonText}>{accountSecondaryActionLabel}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Text style={ui.bodyText}>Manage your account details and membership from the Account screen.</Text>
            <Pressable
              style={ui.secondaryButton}
              onPress={() => {
                router.push(accountRoute);
              }}
            >
              <Text style={ui.secondaryButtonText}>{accountManageActionLabel}</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Voice Settings (New Generations Only)</Text>
          <Text style={ui.bodyText}>
            Select the voice used when you generate new episodes. Note: This does not affect playback of existing episodes in your library or hot stories.
          </Text>
          <Text style={ui.bodyText}>
            {isAnonymous ? "Sign in to select Pro voices." : !hasProAccess ? "Upgrade to Premium to select Pro voices." : "Tap Play to hear a sample."}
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
                  accessibilityState={{ selected: isSelected, disabled: isLockedForUser }}
                  disabled={isLockedForUser}
                  onPress={() => {
                    handleVoiceSelectionPress(voice);
                  }}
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
                      <View style={styles.voiceBadges}>
                        {voice.isPremium ? <Text style={styles.premiumChip}>PRO</Text> : null}
                        {isLockedForUser ? <Text style={styles.lockedChip}>LOCKED</Text> : null}
                      </View>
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
              {isLockedForUser ? <Text style={styles.lockedVoiceHint}>{isAnonymous ? "Sign in to select this Pro voice." : "Upgrade to Premium to select this Pro voice."}</Text> : null}
            </View>
          );
        })}
        {previewError ? <Text style={styles.voicePreviewError}>{previewError}</Text> : null}
      </View>

      {isAdminUser ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Admin: Curation operations</Text>
          <Text style={ui.bodyText}>
            Start manual curation runs and publish weekly ranked picks. All actions are logged in admin audit.
          </Text>
          <Pressable
            style={[ui.secondaryButton, curationDryRun ? styles.adminModeButtonActive : null]}
            onPress={() => setCurationDryRun((value) => !value)}
          >
            <Text style={ui.secondaryButtonText}>{curationDryRun ? "Mode: Dry run" : "Mode: Live run"}</Text>
          </Pressable>
          <Pressable style={ui.primaryButton} onPress={handleAdminRunCurationNow} disabled={adminWorking}>
            <Text style={ui.primaryButtonText}>{adminWorking ? "Saving..." : "Start curation run now"}</Text>
          </Pressable>
          <Text style={styles.adminHelpText}>Run ID</Text>
          <TextInput
            style={styles.adminInput}
            value={curationRunId}
            onChangeText={setCurationRunId}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            placeholderTextColor={palette.textMuted}
          />
          <Text style={styles.adminHelpText}>Ranked picks (1-5)</Text>
          <View style={styles.adminPickGrid}>
            <View style={styles.adminPickCard}>
              <Text style={styles.adminPickTitle}>Rank 1</Text>
              <TextInput
                style={styles.adminInput}
                value={pick1Title}
                onChangeText={setPick1Title}
                placeholder="Title"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={styles.adminInput}
                value={pick1Subreddit}
                onChangeText={setPick1Subreddit}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="r/subreddit"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={[styles.adminInput, styles.adminInputMultiline]}
                value={pick1Reason}
                onChangeText={setPick1Reason}
                multiline
                placeholder="Reason"
                placeholderTextColor={palette.textMuted}
              />
            </View>
            <View style={styles.adminPickCard}>
              <Text style={styles.adminPickTitle}>Rank 2</Text>
              <TextInput
                style={styles.adminInput}
                value={pick2Title}
                onChangeText={setPick2Title}
                placeholder="Title"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={styles.adminInput}
                value={pick2Subreddit}
                onChangeText={setPick2Subreddit}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="r/subreddit"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={[styles.adminInput, styles.adminInputMultiline]}
                value={pick2Reason}
                onChangeText={setPick2Reason}
                multiline
                placeholder="Reason"
                placeholderTextColor={palette.textMuted}
              />
            </View>
            <View style={styles.adminPickCard}>
              <Text style={styles.adminPickTitle}>Rank 3</Text>
              <TextInput
                style={styles.adminInput}
                value={pick3Title}
                onChangeText={setPick3Title}
                placeholder="Title"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={styles.adminInput}
                value={pick3Subreddit}
                onChangeText={setPick3Subreddit}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="r/subreddit"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={[styles.adminInput, styles.adminInputMultiline]}
                value={pick3Reason}
                onChangeText={setPick3Reason}
                multiline
                placeholder="Reason"
                placeholderTextColor={palette.textMuted}
              />
            </View>
            <View style={styles.adminPickCard}>
              <Text style={styles.adminPickTitle}>Rank 4</Text>
              <TextInput
                style={styles.adminInput}
                value={pick4Title}
                onChangeText={setPick4Title}
                placeholder="Title"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={styles.adminInput}
                value={pick4Subreddit}
                onChangeText={setPick4Subreddit}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="r/subreddit"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={[styles.adminInput, styles.adminInputMultiline]}
                value={pick4Reason}
                onChangeText={setPick4Reason}
                multiline
                placeholder="Reason"
                placeholderTextColor={palette.textMuted}
              />
            </View>
            <View style={styles.adminPickCard}>
              <Text style={styles.adminPickTitle}>Rank 5</Text>
              <TextInput
                style={styles.adminInput}
                value={pick5Title}
                onChangeText={setPick5Title}
                placeholder="Title"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={styles.adminInput}
                value={pick5Subreddit}
                onChangeText={setPick5Subreddit}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="r/subreddit"
                placeholderTextColor={palette.textMuted}
              />
              <TextInput
                style={[styles.adminInput, styles.adminInputMultiline]}
                value={pick5Reason}
                onChangeText={setPick5Reason}
                multiline
                placeholder="Reason"
                placeholderTextColor={palette.textMuted}
              />
            </View>
          </View>
          <Pressable style={ui.secondaryButton} onPress={handleAdminPublishCurationPicks} disabled={adminWorking}>
            <Text style={ui.secondaryButtonText}>{adminWorking ? "Saving..." : "Publish ranked picks"}</Text>
          </Pressable>
          {adminStatusMessage ? <Text style={styles.adminStatusText}>{adminStatusMessage}</Text> : null}
        </View>
      ) : null}

      {isAdminUser ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Admin: Reliability rollouts</Text>
          <Text style={ui.bodyText}>Control guarded cache/dx rollouts that affect reliability and diagnostics.</Text>
          <Pressable
            style={[ui.secondaryButton, requestedVoiceVariantGenerationEnabled ? styles.adminModeButtonActive : null]}
            onPress={() => setRequestedVoiceVariantGenerationEnabled((value) => !value)}
          >
            <Text style={ui.secondaryButtonText}>
              Requested voice variant generation: {requestedVoiceVariantGenerationEnabled ? "On" : "Off"}
            </Text>
          </Pressable>
          <Pressable
            style={[ui.secondaryButton, storageProbeEnabled ? styles.adminModeButtonActive : null]}
            onPress={() => setStorageProbeEnabled((value) => !value)}
          >
            <Text style={ui.secondaryButtonText}>Storage probe on cache hits: {storageProbeEnabled ? "On" : "Off"}</Text>
          </Pressable>
          <Pressable
            style={[ui.secondaryButton, adminSessionDiagnosticsEnabled ? styles.adminModeButtonActive : null]}
            onPress={() => setAdminSessionDiagnosticsEnabled((value) => !value)}
          >
            <Text style={ui.secondaryButtonText}>
              Session diagnostics banner: {adminSessionDiagnosticsEnabled ? "On" : "Off"}
            </Text>
          </Pressable>
          <Pressable style={ui.primaryButton} onPress={handleSaveReliabilityRollouts} disabled={adminWorking}>
            <Text style={ui.primaryButtonText}>{adminWorking ? "Saving..." : "Save rollout settings"}</Text>
          </Pressable>
        </View>
      ) : null}

      {isAdminUser ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Admin: Voice cache safety thresholds</Text>
          <Text style={ui.bodyText}>Set generation input guardrails per plan for predictable runtime stability.</Text>
          <Text style={styles.adminHelpText}>Free plan max input characters</Text>
          <TextInput
            style={styles.adminInput}
            value={freePostCharCap}
            onChangeText={setFreePostCharCap}
            keyboardType="number-pad"
            placeholder="20000"
            placeholderTextColor={palette.textMuted}
          />
          <Text style={styles.adminHelpText}>Pro plan max input characters</Text>
          <TextInput
            style={styles.adminInput}
            value={proPostCharCap}
            onChangeText={setProPostCharCap}
            keyboardType="number-pad"
            placeholder="2147483647"
            placeholderTextColor={palette.textMuted}
          />
          <Pressable style={ui.primaryButton} onPress={handleSaveVoiceCacheSafety} disabled={adminWorking}>
            <Text style={ui.primaryButtonText}>{adminWorking ? "Saving..." : "Save threshold settings"}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Membership</Text>
        <Text style={ui.bodyText}>
          {isPremiumUser ? "You're on Premium. Manage purchases and billing details here." : "Upgrade for ad-free listening and full Podcast Mode access."}
        </Text>
        <Pressable
          style={ui.secondaryButton}
          onPress={() => {
            router.push("/(modals)/paywall" as never);
          }}
        >
          <Text style={ui.secondaryButtonText}>{isPremiumUser ? "Manage Membership" : "Upgrade to Premium"}</Text>
        </Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Trust & Legal</Text>
        <Text style={ui.bodyText}>
          Review ParseCast legal policies and requirements before generating content, subscribing, or publishing to app stores.
        </Text>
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
    </ScrollView>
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
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
    },
    voiceBadges: {
      alignItems: "center",
      columnGap: spacing.xs,
      flexDirection: "row",
      marginLeft: spacing.sm,
    },
    voiceLabel: {
      color: palette.textPrimary,
      fontSize: 20,
      fontWeight: "800",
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
    lockedChip: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      color: palette.textMuted,
      fontSize: 11,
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
    adminModeButtonActive: {
      borderColor: palette.accent,
      backgroundColor: palette.accentMuted,
    },
    adminHelpText: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.sm,
      marginBottom: spacing.xs,
    },
    adminInput: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 15,
      minHeight: 44,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    adminInputMultiline: {
      minHeight: 72,
      textAlignVertical: "top",
    },
    adminPickGrid: {
      marginTop: spacing.sm,
      rowGap: spacing.sm,
    },
    adminPickCard: {
      borderColor: palette.border,
      borderWidth: 1,
      borderRadius: 12,
      padding: spacing.sm,
      backgroundColor: palette.surfaceElevated,
      rowGap: spacing.xs,
    },
    adminPickTitle: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
    },
    adminStatusText: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.sm,
    },
  });
