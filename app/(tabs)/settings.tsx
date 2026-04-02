import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { getSupportedVoices } from "@/src/services";
import {
  getAdPlacementConfig,
  getRevenueCatApiKey,
  hasAdMobAppId,
  hasRevenueCatKey,
  RevenueCatService,
} from "@/src/services/monetization";
import { useUserStore } from "@/src/store";
import type { VoiceId } from "@/src/types";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";
import { PRIVACY_POLICY_URL, TERMS_AND_CONDITIONS_URL } from "@/src/features/trust";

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
type PreviewStopReason = "toggle-stop" | "replace-preview" | "playback-error" | "playback-finished" | "unmount";

const EXPO_AUDIO_UNAVAILABLE_PREFIX = "expo-audio native module is unavailable in this app binary.";

interface LoadedExpoAudioModule {
  module: ExpoAudioModule | null;
  reason?: string;
}

const premiumVoices: VoiceId[] = ["Kore", "Lapetus", "Sulafat", "Umbriel"];
const PREVIEW_UNAVAILABLE_MESSAGE =
  "Voice preview isn't available in this app build yet. Rebuild the native app to include expo-audio support.";
const PREVIEW_PLAYBACK_FAILED_MESSAGE = "Couldn't play this voice preview right now. Please try again.";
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
  const monetization = useUserStore((state) => state.monetization);
  const setMonetizationState = useUserStore((state) => state.setMonetizationState);
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountRouteAvailable = accountTabEnabled || __DEV__;
  const accountRoute = accountRouteAvailable ? "/(tabs)/account" : "/(tabs)/settings";
  const accountPrimaryActionLabel = accountRouteAvailable ? "Sign In" : "Open Settings";
  const accountSecondaryActionLabel = accountRouteAvailable ? "Create Account" : "Open Settings";
  const accountManageActionLabel = accountRouteAvailable ? "Open Account" : "Open Settings";

  const adPlacement = getAdPlacementConfig();
  const platform: "ios" | "android" = process.env.EXPO_OS === "ios" ? "ios" : "android";
  const revenueCatReady = hasRevenueCatKey(platform);
  const adMobReady = hasAdMobAppId();
  const isAdmin = profile?.role === "admin" || profile?.role === "owner";

  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [previewLoadingVoice, setPreviewLoadingVoice] = useState<VoiceId | null>(null);
  const [activePreviewVoice, setActivePreviewVoice] = useState<VoiceId | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewPlayerRef = useRef<AudioPlayer | null>(null);
  const previewStatusSubscriptionRef = useRef<PlayerSubscription | null>(null);
  const previewLifecycleIdRef = useRef(0);
  const activePreviewVoiceRef = useRef<VoiceId | null>(null);
  const previewLoadingVoiceRef = useRef<VoiceId | null>(null);

  const quotaSnapshot = useMemo(() => {
    if (!profile) {
      return null;
    }

    const quotaCharsUsed =
      typeof profile.quota?.charsUsedToday === "number" && Number.isFinite(profile.quota.charsUsedToday)
        ? profile.quota.charsUsedToday
        : null;
    const quotaTotalBudget =
      typeof profile.quota?.totalBudgetChars === "number" && Number.isFinite(profile.quota.totalBudgetChars)
        ? profile.quota.totalBudgetChars
        : null;
    const fallbackCharsUsed =
      typeof profile.dailyCharsUsed === "number" && Number.isFinite(profile.dailyCharsUsed) ? profile.dailyCharsUsed : 0;
    const fallbackTotalBudgetBase =
      typeof profile.dailyCharLimit === "number" && Number.isFinite(profile.dailyCharLimit) ? profile.dailyCharLimit : 0;
    const fallbackRewardChars =
      typeof profile.adRewardChars === "number" && Number.isFinite(profile.adRewardChars) ? profile.adRewardChars : 0;
    const fallbackTotalBudget = Math.max(fallbackTotalBudgetBase + fallbackRewardChars, 0);

    return {
      charsUsedToday: quotaCharsUsed ?? fallbackCharsUsed,
      totalBudgetChars: Math.max(quotaTotalBudget ?? fallbackTotalBudget, 0),
      usedFallback: quotaCharsUsed === null || quotaTotalBudget === null,
    };
  }, [profile]);

  useEffect(() => {
    if (!profile || !quotaSnapshot?.usedFallback) {
      return;
    }

    logger.warn("settings.quota.fallback-applied", {
      userId: profile.id,
      hasQuotaObject: typeof profile.quota === "object" && profile.quota !== null,
      hasQuotaCharsUsed: typeof profile.quota?.charsUsedToday === "number",
      hasQuotaTotalBudget: typeof profile.quota?.totalBudgetChars === "number",
    });
  }, [profile, quotaSnapshot]);

  const quotaRatio = quotaSnapshot
    ? Math.min(1, quotaSnapshot.charsUsedToday / Math.max(quotaSnapshot.totalBudgetChars, 1))
    : 0;

  const adminPlanRows = useMemo(
    () => [
      { label: "Session", value: isAnonymous ? "Anonymous" : "Signed in" },
      { label: "Current Tier", value: monetization.planTier.toUpperCase() },
      {
        label: "Character Budget",
        value: quotaSnapshot
          ? `${quotaSnapshot.charsUsedToday.toLocaleString()} / ${quotaSnapshot.totalBudgetChars.toLocaleString()} chars used`
          : "Profile unavailable",
      },
      { label: "Entitlement", value: monetization.entitlements.proAccess },
    ],
    [isAnonymous, monetization.entitlements.proAccess, monetization.planTier, quotaSnapshot]
  );

  const adRows = useMemo(
    () => [
      { label: "Interstitial Frequency", value: `Every ${monetization.adPolicy.interstitialFrequency} generations` },
      { label: "Banner Unit ID", value: adPlacement.bannerUnitId || "Missing AdMob banner ID" },
      { label: "Interstitial Unit ID", value: adPlacement.interstitialUnitId || "Missing AdMob interstitial ID" },
    ],
    [adPlacement.bannerUnitId, adPlacement.interstitialUnitId, monetization.adPolicy.interstitialFrequency]
  );

  const setPreviewLoadingVoiceState = useCallback((voice: VoiceId | null): void => {
    previewLoadingVoiceRef.current = voice;
    setPreviewLoadingVoice(voice);
  }, []);

  const setActivePreviewVoiceState = useCallback((voice: VoiceId | null): void => {
    activePreviewVoiceRef.current = voice;
    setActivePreviewVoice(voice);
  }, []);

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
      logger.debug("settings.voice-preview.stop-request", {
        reason,
        lifecycleId,
        activeVoice: activePreviewVoiceRef.current,
        loadingVoice: previewLoadingVoiceRef.current,
      });
      setPreviewLoadingVoiceState(null);
      setActivePreviewVoiceState(null);
      await cleanupPreviewResources("stop-request", { reason, lifecycleId });
    },
    [cleanupPreviewResources, setActivePreviewVoiceState, setPreviewLoadingVoiceState]
  );

  useEffect(() => {
    return () => {
      void stopVoicePreview("unmount");
    };
  }, [stopVoicePreview]);

  useEffect(() => {
    if (isAnonymous && isPremiumVoice(selectedVoice)) {
      setVoicePreference("Puck");
    }
  }, [isAnonymous, selectedVoice, setVoicePreference]);

  const handleRefreshEntitlements = async () => {
    if (!revenueCatReady) {
      setRefreshError("RevenueCat key missing for this platform.");
      return;
    }

    try {
      const service = new RevenueCatService();
      const key = getRevenueCatApiKey(platform);
      await service.configure(key);
      const snapshot = await service.getSnapshot();
      setMonetizationState({
        ...monetization,
        entitlements: {
          proAccess: snapshot.entitlementStatus,
        },
        planTier: snapshot.entitlementStatus === "active" ? "pro" : "free",
      });
      setRefreshError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "RevenueCat module unavailable.";
      setRefreshError(message);
    }
  };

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
    const currentActiveVoice = activePreviewVoiceRef.current;
    const currentLoadingVoice = previewLoadingVoiceRef.current;
    logger.debug("settings.voice-preview.press", {
      voiceId: voiceOption.id,
      activeVoice: currentActiveVoice,
      loadingVoice: currentLoadingVoice,
    });

    setPreviewError(null);
    if (voiceOption.sampleAsset === null) {
      logger.warn("settings.voice-preview.sample-missing", { voiceId: voiceOption.id });
      setPreviewError(`Preview unavailable for ${voiceOption.label}.`);
      return;
    }

    if (currentActiveVoice === voiceOption.id || currentLoadingVoice === voiceOption.id) {
      await stopVoicePreview("toggle-stop");
      return;
    }

    if (currentActiveVoice !== null || currentLoadingVoice !== null || previewPlayerRef.current !== null) {
      await stopVoicePreview("replace-preview");
    }

    const lifecycleId = ++previewLifecycleIdRef.current;
    setPreviewLoadingVoiceState(voiceOption.id);
    setActivePreviewVoiceState(null);

    const loaded = loadExpoAudioModule();
      if (!loaded.module) {
        logger.warn("settings.voice-preview.audio-module-unavailable", {
          voiceId: voiceOption.id,
        lifecycleId,
        reason: loaded.reason ?? "Unknown expo-audio module load failure.",
      });
      setPreviewError(PREVIEW_UNAVAILABLE_MESSAGE);
      setPreviewLoadingVoiceState(null);
      setActivePreviewVoiceState(null);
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
      setPreviewLoadingVoiceState(null);
      setActivePreviewVoiceState(voiceOption.id);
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
  }, [setActivePreviewVoiceState, setPreviewLoadingVoiceState, stopVoicePreview]);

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
        <Text style={ui.sectionTitle}>Voice Selection & Preview</Text>
          <Text style={ui.bodyText}>
            Select a voice and preview it. {isAnonymous ? "Sign in to select Pro voices." : "Tap Play to hear a sample."}
          </Text>
          {voiceOptions.map((voice) => {
            const isSelected = voice.id === selectedVoice;
            const isPreviewLoading = previewLoadingVoice === voice.id;
            const isPreviewActive = activePreviewVoice === voice.id;
            const isCurrentPreviewVoice = isPreviewLoading || isPreviewActive;
            const isLockedForAnonymous = isAnonymous && voice.isPremium;
            const isPreviewDisabled = voice.sampleAsset === null;
            const previewButtonLabel = isPreviewLoading ? "Loading..." : isCurrentPreviewVoice ? "Stop" : "Play";
            return (
            <View
              key={voice.id}
              style={[
                styles.voiceOption,
                isSelected ? styles.voiceOptionSelected : null,
                isLockedForAnonymous ? styles.voiceOptionLocked : null,
              ]}
            >
              <View style={styles.voiceRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected, disabled: isLockedForAnonymous }}
                  disabled={isLockedForAnonymous}
                  onPress={() => {
                    handleVoiceSelectionPress(voice);
                  }}
                  style={[styles.voiceSelectArea, isLockedForAnonymous ? styles.voiceSelectAreaDisabled : null]}
                >
                  <View
                    style={[
                      styles.selectionIndicator,
                      isSelected ? styles.selectionIndicatorSelected : null,
                      isLockedForAnonymous ? styles.selectionIndicatorLocked : null,
                    ]}
                  />
                  <View style={styles.voiceTextBlock}>
                    <View style={styles.voiceHeader}>
                      <Text style={[styles.voiceLabel, isSelected ? styles.voiceLabelSelected : null]}>{voice.label}</Text>
                      <View style={styles.voiceBadges}>
                        {voice.isPremium ? <Text style={styles.premiumChip}>PRO</Text> : null}
                        {isLockedForAnonymous ? <Text style={styles.lockedChip}>LOCKED</Text> : null}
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
                    isPreviewActive ? styles.previewControlButtonActive : null,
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
                      isPreviewActive ? styles.previewControlButtonTextActive : null,
                      isPreviewDisabled ? styles.previewControlButtonTextDisabled : null,
                    ]}
                  >
                    {previewButtonLabel}
                  </Text>
                </Pressable>
              </View>
              {isLockedForAnonymous ? <Text style={styles.lockedVoiceHint}>Sign in to select this Pro voice.</Text> : null}
            </View>
          );
        })}
        {previewError ? <Text style={styles.voicePreviewError}>{previewError}</Text> : null}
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

      {isAdmin ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Plan & Quota</Text>
          {adminPlanRows.map((row) => (
            <View key={row.label} style={styles.settingRow}>
              <Text style={styles.settingLabel}>{row.label}</Text>
              <Text style={styles.settingValue}>{row.value}</Text>
            </View>
          ))}
          {profile ? (
            <View style={styles.quotaTrack}>
              <View style={[styles.quotaFill, { width: `${quotaRatio * 100}%` }]} />
            </View>
          ) : null}
          <Pressable style={ui.primaryButton} onPress={() => void handleRefreshEntitlements()}>
            <Text style={ui.primaryButtonText}>
              {revenueCatReady ? "Refresh Entitlements" : "RevenueCat key missing (skipped in dev)"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {isAdmin ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Ads & Runtime (Admin)</Text>
          {adRows.map((row) => (
            <View key={row.label} style={styles.settingRow}>
              <Text style={styles.settingLabel}>{row.label}</Text>
              <Text style={styles.settingValue}>{row.value}</Text>
            </View>
          ))}
          <View style={styles.runtimeBlock}>
            <View style={styles.runtimeRow}>
              <ActivityIndicator size="small" color={palette.accent} />
              <Text style={styles.runtimeText}>
                Entitlement: {monetization.entitlements.proAccess} • Voice: {selectedVoice}
              </Text>
            </View>
            <Text style={styles.runtimeText}>AdMob runtime: {adMobReady ? "configured" : "testing mode"}</Text>
          </View>
        </View>
      ) : null}

      {refreshError && isAdmin ? (
        <View style={ui.errorCard}>
          <Text style={ui.sectionTitle}>Recovery Guidance</Text>
          <Text style={ui.errorText} selectable>
            Verify RevenueCat keys and platform app IDs, then retry entitlement sync.
          </Text>
          <Text style={ui.errorText} selectable>
            Last entitlement sync error: {refreshError}
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    accountActionRow: {
      columnGap: spacing.sm,
      flexDirection: "row",
      marginTop: spacing.sm,
    },
    accountActionButton: {
      flex: 1,
      marginTop: 0,
    },
    accountSecondaryButton: {
      minHeight: 52,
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
    settingRow: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      marginBottom: spacing.sm,
      paddingBottom: spacing.sm,
    },
    settingLabel: {
      color: palette.textMuted,
      fontSize: 13,
      marginBottom: spacing.xxs,
      textTransform: "uppercase",
    },
    settingValue: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "600",
    },
    quotaTrack: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 999,
      height: 10,
      marginBottom: spacing.md,
      marginTop: spacing.sm,
      overflow: "hidden",
      width: "100%",
    },
    quotaFill: {
      backgroundColor: palette.accent,
      height: "100%",
    },
    runtimeBlock: {
      backgroundColor: palette.accentMuted,
      borderRadius: 14,
      marginTop: spacing.sm,
      padding: spacing.md,
    },
    runtimeRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    runtimeText: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 21,
    },
  });
