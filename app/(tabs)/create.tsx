import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useGenerateAudio } from "@/src/features/generation";
import { useLibrary } from "@/src/features/library";
import { Banner } from "@/src/components/ui/Banner";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useOfflineState } from "@/src/hooks/useOfflineState";
import { resolveAccountEntryRoute } from "@/src/features/auth";
import { useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing } from "@/src/theme";
import type { Entitlements } from "@/src/types/monetization";
import type {
  GenerateAudioRequest,
  GenerationJobCacheReusedResponse,
  GenerationMode,
  VoiceId,
} from "@/src/types";
import { createClientLogger } from "@/src/utils/client-logger";
import { getPodcastVoices } from "@/src/services";
import { getVoicePreviewSampleAsset, NARRATION_VOICES } from "@/src/config/voice-config";
import { PRO_GENERATIONS_CAP } from "@/src/services/monetization/trial";

const logger = createClientLogger("home-screen");

interface GenerationState {
  redditUrl: string;
  errorMessage: string | null;
  cacheReuseNotice: GenerationJobCacheReusedResponse | null;
  generationMode: GenerationMode;
  narrationVoiceId: VoiceId;
  podcastHostVoiceId: VoiceId;
  podcastGuestVoiceId: VoiceId;
}

type GenerationAction =
  | { type: "SET_REDDIT_URL"; payload: string }
  | { type: "SET_ERROR_MESSAGE"; payload: string | null }
  | { type: "SET_CACHE_REUSE_NOTICE"; payload: GenerationJobCacheReusedResponse | null }
  | { type: "SET_GENERATION_MODE"; payload: GenerationMode }
  | { type: "SET_NARRATION_VOICE"; payload: VoiceId }
  | { type: "SET_HOST_VOICE"; payload: VoiceId }
  | { type: "SET_GUEST_VOICE"; payload: VoiceId };

interface VoicePreviewPlaybackState {
  phase: "idle" | "starting" | "playing";
  voiceId: VoiceId | null;
}

const idleVoicePreviewPlaybackState: VoicePreviewPlaybackState = {
  phase: "idle",
  voiceId: null,
};

function generationReducer(state: GenerationState, action: GenerationAction): GenerationState {
  switch (action.type) {
    case "SET_REDDIT_URL": return { ...state, redditUrl: action.payload };
    case "SET_ERROR_MESSAGE": return { ...state, errorMessage: action.payload };
    case "SET_CACHE_REUSE_NOTICE": return { ...state, cacheReuseNotice: action.payload };
    case "SET_GENERATION_MODE": return { ...state, generationMode: action.payload };
    case "SET_NARRATION_VOICE": return { ...state, narrationVoiceId: action.payload };
    case "SET_HOST_VOICE": return { ...state, podcastHostVoiceId: action.payload };
    case "SET_GUEST_VOICE": return { ...state, podcastGuestVoiceId: action.payload };
    default: return state;
  }
}

const generationModeOptions: Array<{ value: GenerationMode; label: string }> = [
  { value: "narration", label: "Narration" },
  { value: "podcast", label: "Podcast Mode (Experimental)" },
];

function toNonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(Math.floor(value), 0);
}

function resolveGenerationBalance(entitlements: Entitlements, hasPremiumAccess: boolean) {
  const trialRemaining = toNonNegativeInt(entitlements.trialGenerationsRemaining);
  const proGenerationsRemaining = toNonNegativeInt(entitlements.proGenerationsRemaining ?? entitlements.subscriptionCredits);
  const proGenerationsCap = Math.max(
    toNonNegativeInt(entitlements.proGenerationsCap ?? PRO_GENERATIONS_CAP),
    PRO_GENERATIONS_CAP
  );
  const breakdown = hasPremiumAccess
    ? `Pro generations ${proGenerationsRemaining}/${proGenerationsCap}`
    : `Trial ${trialRemaining} • Subscription credits ${proGenerationsRemaining}`;

  return {
    total: trialRemaining + proGenerationsRemaining,
    trialRemaining,
    proGenerationsRemaining,
    proGenerationsCap,
    breakdown,
  };
}

function describeGenerationMode(mode: GenerationMode, narrationVoiceId: VoiceId, hostVoiceId: VoiceId, guestVoiceId: VoiceId): { label: string; body: string } {
  if (mode === "podcast") {
    return {
      label: "Podcast ready",
      body: `Podcast mode will queue a two-voice episode using ${hostVoiceId} and ${guestVoiceId}.`,
    };
  }

  return {
    label: "Narration ready",
    body: `Narration mode will queue a single-voice episode using ${narrationVoiceId}.`,
  };
}

function loadExpoAudioModule(): {
  createAudioPlayer: (asset: number, options?: { updateInterval?: number }) => {
    addListener: (eventName: "playbackStatusUpdate", callback: (status: { didJustFinish?: boolean }) => void) => { remove: () => void };
    play: () => void;
    pause: () => void;
    remove: () => void;
    seekTo: (time: number) => Promise<void>;
    playing?: boolean;
    currentStatus?: { isLoaded?: boolean; currentTime?: number };
  };
  setAudioModeAsync: (mode: {
    allowsRecording: boolean;
    playsInSilentMode: boolean;
    shouldPlayInBackground: boolean;
    shouldRouteThroughEarpiece: boolean;
    interruptionMode: "duckOthers";
  }) => Promise<void>;
} | null {
  try {
    const module = require("expo-audio");
    if (!module || typeof module.createAudioPlayer !== "function" || typeof module.setAudioModeAsync !== "function") {
      return null;
    }
    return module as any;
  } catch {
    return null;
  }
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountRoute = resolveAccountEntryRoute(accountTabEnabled);
  const planTier = useUserStore((state) => state.monetization.planTier);
  const entitlements = useUserStore((state) => state.monetization.entitlements);
  const hasPremiumAccess =
    planTier === "pro" || entitlements.proAccess === "active";
  const generationBalance = useMemo(
    () => resolveGenerationBalance(entitlements, hasPremiumAccess),
    [entitlements, hasPremiumAccess]
  );

  const { refresh: refreshLibrary, pendingGenerations: activeJobs } = useLibrary();
  const { loading: isGenerating, generate, statusMessage } = useGenerateAudio();
  const isOffline = useOfflineState();
  const [processingNotice, setProcessingNotice] = useState<string | null>(null);

  // Get podcast voices for default selection
  const podcastVoices = useMemo(() => getPodcastVoices(), []);
  const defaultPodcastHost = podcastVoices[0] ?? ("Puck" as VoiceId);
  const defaultPodcastGuest = podcastVoices[1] ?? ("Kore" as VoiceId);

  const [state, dispatch] = useReducer(generationReducer, {
    redditUrl: "",
    errorMessage: null,
    cacheReuseNotice: null,
    generationMode: "narration",
    narrationVoiceId: "Heart" as VoiceId,
    podcastHostVoiceId: defaultPodcastHost,
    podcastGuestVoiceId: defaultPodcastGuest,
  });
  const [previewPlayback, setPreviewPlayback] = useState<VoicePreviewPlaybackState>(idleVoicePreviewPlaybackState);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewLifecycleIdRef = useRef(0);
  const previewPlayerRef = useRef<{
    addListener: (eventName: "playbackStatusUpdate", callback: (status: { didJustFinish?: boolean }) => void) => { remove: () => void };
    play: () => void;
    pause: () => void;
    remove: () => void;
    seekTo: (time: number) => Promise<void>;
    playing?: boolean;
    currentStatus?: { isLoaded?: boolean; currentTime?: number };
  } | null>(null);
  const previewSubscriptionRef = useRef<{ remove: () => void } | null>(null);

  const stopVoicePreview = useCallback(async (): Promise<void> => {
    previewLifecycleIdRef.current += 1;

    const subscription = previewSubscriptionRef.current;
    previewSubscriptionRef.current = null;
    if (subscription) {
      subscription.remove();
    }

    const player = previewPlayerRef.current;
    previewPlayerRef.current = null;
    if (player) {
      try {
        if (player.playing) {
          player.pause();
        }
      } catch (error) {
        logger.warn("create.voice-preview.pause-failed", {
          errorMessage: error instanceof Error ? error.message : "Unknown pause error",
        });
      }

      try {
        if (player.currentStatus?.isLoaded && typeof player.currentStatus.currentTime === "number" && player.currentStatus.currentTime > 0) {
          await player.seekTo(0);
        }
      } catch (error) {
        logger.warn("create.voice-preview.seek-failed", {
          errorMessage: error instanceof Error ? error.message : "Unknown seek error",
        });
      }

      try {
        player.remove();
      } catch (error) {
        logger.warn("create.voice-preview.remove-failed", {
          errorMessage: error instanceof Error ? error.message : "Unknown remove error",
        });
      }
    }

    setPreviewPlayback(idleVoicePreviewPlaybackState);
  }, []);

  const handleVoicePreviewPress = useCallback(async (voiceId: VoiceId): Promise<void> => {
    setPreviewError(null);
    const sampleAsset = getVoicePreviewSampleAsset(voiceId);
    if (sampleAsset === null) {
      setPreviewError(`Preview unavailable for ${voiceId}.`);
      return;
    }

    if (previewPlayback.voiceId === voiceId && previewPlayback.phase !== "idle") {
      await stopVoicePreview();
      return;
    }

    if (previewPlayback.phase !== "idle") {
      await stopVoicePreview();
    }

    const audioModule = loadExpoAudioModule();
    if (!audioModule) {
      setPreviewError("Voice preview is unavailable in this app build.");
      return;
    }

    setPreviewPlayback({ phase: "starting", voiceId });
    const lifecycleId = previewLifecycleIdRef.current + 1;
    previewLifecycleIdRef.current = lifecycleId;

    try {
      await audioModule.setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
        interruptionMode: "duckOthers",
      });

      if (previewLifecycleIdRef.current !== lifecycleId) {
        return;
      }

      const player = audioModule.createAudioPlayer(sampleAsset, { updateInterval: 100 });
      const subscription = player.addListener("playbackStatusUpdate", (status) => {
        if (status.didJustFinish) {
          if (previewLifecycleIdRef.current === lifecycleId) {
            void stopVoicePreview();
          }
        }
      });

      if (previewLifecycleIdRef.current !== lifecycleId) {
        subscription.remove();
        player.remove();
        return;
      }

      previewPlayerRef.current = player;
      previewSubscriptionRef.current = subscription;
      setPreviewPlayback({ phase: "playing", voiceId });
      player.play();
    } catch (error) {
      logger.warn("create.voice-preview.playback-failed", {
        voiceId,
        errorMessage: error instanceof Error ? error.message : "Unknown playback error",
      });
      setPreviewError("Couldn't play this voice preview right now.");
      await stopVoicePreview();
    }
  }, [previewPlayback.phase, previewPlayback.voiceId, stopVoicePreview]);

  useFocusEffect(
    useCallback(() => {
      void refreshLibrary();
      return () => {
        void stopVoicePreview();
      };
    }, [refreshLibrary, stopVoicePreview])
  );

  useEffect(() => {
    return () => {
      void stopVoicePreview();
    };
  }, [stopVoicePreview]);

  useEffect(() => {
    void stopVoicePreview();
    setPreviewError(null);
  }, [state.generationMode, stopVoicePreview]);

  useEffect(() => {
    if (isGenerating) {
      setProcessingNotice(statusMessage || "Submitting to the queue...");
      return;
    }

    setProcessingNotice(null);
  }, [isGenerating, statusMessage]);

  const submitGenerationRequest = useCallback(async (requestPayload: GenerateAudioRequest, isRetry: boolean) => {
    const requestKey = [
      requestPayload.mode ?? "narration",
      requestPayload.voiceId,
      requestPayload.podcastHostVoiceId ?? "none",
      requestPayload.podcastGuestVoiceId ?? "none",
      requestPayload.confirmVoiceVariant === true ? "confirm" : "default",
      requestPayload.redditUrl.trim().toLowerCase(),
    ].join(":");
    dispatch({ type: "SET_ERROR_MESSAGE", payload: null });
    dispatch({ type: "SET_CACHE_REUSE_NOTICE", payload: null });

    const result = await generate(requestPayload);
    if (result.outcome === "queued") {
      logger.info("generation.request.completed", { requestKey, isRetry });
      dispatch({ type: "SET_REDDIT_URL", payload: "" });
      router.push(`/(tabs)/library?generationQueuedSync=${Date.now()}` as never);
      return true;
    }

    if (result.outcome === "cache_reused" && result.response?.outcome === "cache_reused") {
      dispatch({ type: "SET_ERROR_MESSAGE", payload: null });
      dispatch({ type: "SET_CACHE_REUSE_NOTICE", payload: result.response });
      dispatch({ type: "SET_REDDIT_URL", payload: "" });
      try {
        await refreshLibrary();
      } catch (error) {
        logger.debug("generation.cache-reused.refresh-failed", {
          requestKey,
          errorMessage: error instanceof Error ? error.message : "Unknown refresh failure.",
        });
      }
      return true;
    }

    if (result.outcome === "voice_variant_confirmation_required" && result.response?.outcome === "voice_variant_confirmation_required") {
      const confirmationResponse = result.response;
      Alert.alert("Generate a new voice variant?", `${confirmationResponse.detail}`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Generate",
          onPress: () => {
            const confirmed = { ...requestPayload, confirmVoiceVariant: true, requestId: `mobile-confirm-${Date.now()}` };
            void submitGenerationRequest(confirmed, true);
          },
        },
      ]);
      return false;
    }

    logger.warn("generation.request.failed", { requestKey, isRetry, outcome: result.outcome });
    return false;
  }, [generate, refreshLibrary]);

  const handleGeneratePress = useCallback(async () => {
    if (isOffline) {
      dispatch({ type: "SET_ERROR_MESSAGE", payload: "You're offline. Connect to the internet to generate new episodes." });
      Alert.alert(
        "You're offline",
        "Connect to the internet to queue new episodes. You can still play downloaded episodes from Library."
      );
      return;
    }

    const cleanUrl = state.redditUrl.trim();
    if (cleanUrl.length === 0) {
      dispatch({ type: "SET_ERROR_MESSAGE", payload: "Please enter a valid Reddit URL." });
      return;
    }
    const isPodcastMode = state.generationMode === "podcast";
    
    // Validate podcast mode voice requirements
    if (isPodcastMode && state.podcastHostVoiceId === state.podcastGuestVoiceId) {
      dispatch({ type: "SET_ERROR_MESSAGE", payload: "Host and speaker voices must be different in podcast mode." });
      return;
    }
    
    const requestPayload: GenerateAudioRequest = {
      redditUrl: cleanUrl,
      voiceId: isPodcastMode ? state.podcastHostVoiceId : state.narrationVoiceId,
      mode: state.generationMode,
      requestId: `mobile-submit-${Date.now()}`,
      ...(isPodcastMode
        ? {
            podcastHostVoiceId: state.podcastHostVoiceId,
            podcastGuestVoiceId: state.podcastGuestVoiceId,
          }
        : {}),
      };
    await submitGenerationRequest(requestPayload, false);
  }, [isOffline, state.redditUrl, state.generationMode, state.narrationVoiceId, state.podcastHostVoiceId, state.podcastGuestVoiceId, submitGenerationRequest]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView
        style={ui.screen}
        contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xxxl }]}
        contentInsetAdjustmentBehavior="automatic"
      >
        <GenerationForm
          redditUrl={state.redditUrl}
          setRedditUrl={(val: string) => dispatch({ type: "SET_REDDIT_URL", payload: val })}
          isGenerating={isGenerating}
          onGenerate={handleGeneratePress}
          showGenerationBalance
          generationBalance={generationBalance}
          hasPremiumAccess={hasPremiumAccess}
          isAnonymous={isAnonymous}
          errorMessage={state.errorMessage}
          generationMode={state.generationMode}
          setGenerationMode={(val: GenerationMode) => dispatch({ type: "SET_GENERATION_MODE", payload: val })}
          narrationVoiceId={state.narrationVoiceId}
          setNarrationVoice={(val: VoiceId) => dispatch({ type: "SET_NARRATION_VOICE", payload: val })}
          podcastHostVoiceId={state.podcastHostVoiceId}
          setHostVoice={(val: VoiceId) => dispatch({ type: "SET_HOST_VOICE", payload: val })}
          podcastGuestVoiceId={state.podcastGuestVoiceId}
          setGuestVoice={(val: VoiceId) => dispatch({ type: "SET_GUEST_VOICE", payload: val })}
          previewPlayback={previewPlayback}
          previewError={previewError}
          onPreviewVoice={handleVoicePreviewPress}
          palette={palette}
          ui={ui}
        />

        {isAnonymous && !readOnlyModeEnabled && (
          <AuthCtaCard accountRoute={accountRoute} ui={ui} />
        )}

        {processingNotice ? (
          <View style={styles.processingNotice}>
            <Banner message={processingNotice} type="info" />
          </View>
        ) : null}

        {state.cacheReuseNotice && (
          <CacheReuseNotice
            notice={state.cacheReuseNotice}
            onOpenLibrary={() => {
              dispatch({ type: "SET_CACHE_REUSE_NOTICE", payload: null });
              router.push(`/(tabs)/library?cacheHitSync=${Date.now()}` as never);
            }}
            onDismiss={() => dispatch({ type: "SET_CACHE_REUSE_NOTICE", payload: null })}
            palette={palette}
            ui={ui}
          />
        )}

        <ActiveJobsSection activeJobs={activeJobs} ui={ui} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function AuthCtaCard({ accountRoute, ui }: any) {
  return (
    <View style={ui.card} testID="create-auth-cta-card">
      <Text style={ui.sectionTitle}>Sync your library</Text>
      <Text style={ui.bodyText}>Sign in to access your episodes on any device.</Text>
      <Pressable style={ui.primaryButton} onPress={() => router.push(accountRoute)}>
        <Text style={ui.primaryButtonText}>Sign In</Text>
      </Pressable>
    </View>
  );
}

function GenerationForm({
  redditUrl,
  setRedditUrl,
  isGenerating,
  onGenerate,
  showGenerationBalance,
  generationBalance,
  hasPremiumAccess,
  isAnonymous,
  errorMessage,
  generationMode,
  setGenerationMode,
  narrationVoiceId,
  setNarrationVoice,
  podcastHostVoiceId,
  setHostVoice,
  podcastGuestVoiceId,
  setGuestVoice,
  previewPlayback,
  previewError,
  onPreviewVoice,
  palette,
  ui,
}: any) {
  const modePreview = describeGenerationMode(generationMode, narrationVoiceId, podcastHostVoiceId, podcastGuestVoiceId);
  const podcastVoices = getPodcastVoices();
  const generationLabel = generationBalance.total === 1 ? "generation" : "generations";

  return (
    <View style={ui.card} testID="create-reddit-card">
      <Text style={[ui.sectionTitle, styles.redditSectionTitle]}>Reddit Link</Text>
      {showGenerationBalance ? (
        <View style={styles.inlineBalanceContainer} testID="create-inline-generation-balance">
          <Text style={[styles.inlineBalanceLabel, { color: palette.textMuted }]}>Generation balance</Text>
          <Text style={[styles.inlineBalanceTotal, { color: palette.textPrimary }]}>
            {generationBalance.total} {generationLabel} remaining
          </Text>
          <Text style={[ui.bodyText, styles.inlineBalanceBreakdown]}>
            {hasPremiumAccess
              ? generationBalance.breakdown
              : `Trial ${generationBalance.trialRemaining} • Subscription credits ${generationBalance.proGenerationsRemaining}`}
          </Text>
          {isAnonymous ? (
            <Text style={[ui.bodyText, styles.inlineBalanceHint, { color: palette.textMuted }]}>
              Sign in to keep your balance synced.
            </Text>
          ) : null}
        </View>
      ) : null}
      <TextInput
        style={[styles.input, { color: palette.textPrimary, borderColor: palette.border }]}
        placeholder="https://reddit.com/r/..."
        placeholderTextColor={palette.textMuted}
        value={redditUrl}
        onChangeText={setRedditUrl}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!isGenerating}
      />
      {errorMessage && <Text style={styles.errorText}>{errorMessage}</Text>}
      <Pressable
        onPress={() => router.push("/(modals)/reddit-link-help" as never)}
        style={[styles.helperButton, { borderColor: palette.accent }]}
        accessible={true}
        accessibilityLabel="How do I get this link? Help and instructions"
      >
        <Text style={[styles.helperButtonText, { color: palette.accent }]}>
          ? How do I get this link?
        </Text>
      </Pressable>
      
      <View style={{ marginTop: spacing.md }}>
        <Text style={ui.sectionTitle}>Mode</Text>
        <View style={styles.modeRow}>
          {generationModeOptions.map(opt => (
            <Pressable
              key={opt.value}
              style={[styles.modeChip, generationMode === opt.value && { backgroundColor: palette.accent }]}
              onPress={() => setGenerationMode(opt.value)}
            >
              <Text style={[styles.modeChipText, generationMode === opt.value && { color: "#000" }]}>{opt.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {generationMode === "narration" && (
        <View style={{ marginTop: spacing.md }}>
          <Text style={ui.sectionTitle}>Narration Voice</Text>
          <View style={styles.narrationVoicesContainer}>
            {NARRATION_VOICES.map((voiceConfig) => {
              const previewUnavailable = getVoicePreviewSampleAsset(voiceConfig.id) === null;
              const previewLabel =
                previewUnavailable
                  ? "N/A"
                  : previewPlayback.phase === "starting" && previewPlayback.voiceId === voiceConfig.id
                    ? "Loading..."
                    : previewPlayback.phase === "playing" && previewPlayback.voiceId === voiceConfig.id
                      ? "Stop"
                      : "Play";
              const previewAccessibilityLabel = previewUnavailable
                ? `${voiceConfig.label} preview unavailable`
                : `${previewLabel} ${voiceConfig.label} preview`;
              return (
                <Pressable
                  key={voiceConfig.id}
                  style={[
                    styles.narrationVoiceCard,
                    {
                      borderColor: narrationVoiceId === voiceConfig.id ? palette.accent : palette.border,
                      backgroundColor: narrationVoiceId === voiceConfig.id ? palette.accentMuted : palette.surfaceElevated,
                    },
                  ]}
                  onPress={() => setNarrationVoice(voiceConfig.id)}
                  testID={`narration-voice-${voiceConfig.id}`}
                >
                  <Text style={[styles.narrationVoiceLabel, { color: palette.textPrimary }]}>
                    {voiceConfig.label}
                  </Text>
                  {voiceConfig.badge && (
                    <Text style={[styles.narrationVoiceBadge, { color: palette.accent }]}>
                      {voiceConfig.badge}
                    </Text>
                  )}
                  <Pressable
                    style={[
                      styles.previewControlButton,
                      { borderColor: palette.border, backgroundColor: palette.surfaceElevated },
                      previewUnavailable ? styles.previewControlButtonDisabled : null,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={previewAccessibilityLabel}
                    accessibilityHint={previewUnavailable ? "Preview sample is not available for this voice yet." : "Plays or stops this voice sample."}
                    onPress={(event) => {
                      event.stopPropagation();
                      void onPreviewVoice(voiceConfig.id);
                    }}
                    disabled={previewUnavailable}
                    testID={`narration-preview-${voiceConfig.id}`}
                  >
                    <Text style={[styles.previewControlText, { color: previewUnavailable ? palette.textMuted : palette.accent }]}>
                      {previewLabel}
                    </Text>
                  </Pressable>
                  {narrationVoiceId === voiceConfig.id && (
                    <View style={[styles.narrationVoiceCheckmark, { backgroundColor: palette.accent }]} />
                  )}
                </Pressable>
              );
            })}
          </View>
          {previewError ? (
            <Text style={[styles.previewErrorText, { color: palette.warning }]}>{previewError}</Text>
          ) : null}
        </View>
      )}

      {generationMode === "podcast" && (
        <View style={{ marginTop: spacing.md }}>
          <Text style={ui.sectionTitle}>Podcast Voices</Text>
          {(() => {
            const hostPreviewUnavailable = getVoicePreviewSampleAsset(podcastHostVoiceId) === null;
            const guestPreviewUnavailable = getVoicePreviewSampleAsset(podcastGuestVoiceId) === null;
            const hostPreviewLabel =
              hostPreviewUnavailable
                ? "Unavailable"
                : previewPlayback.phase === "starting" && previewPlayback.voiceId === podcastHostVoiceId
                  ? "Loading..."
                  : previewPlayback.phase === "playing" && previewPlayback.voiceId === podcastHostVoiceId
                    ? "Stop"
                    : "Play";
            const guestPreviewLabel =
              guestPreviewUnavailable
                ? "Unavailable"
                : previewPlayback.phase === "starting" && previewPlayback.voiceId === podcastGuestVoiceId
                  ? "Loading..."
                  : previewPlayback.phase === "playing" && previewPlayback.voiceId === podcastGuestVoiceId
                    ? "Stop"
                    : "Play";
            const hostPreviewAccessibilityLabel = hostPreviewUnavailable
              ? "Host voice preview unavailable"
              : `${hostPreviewLabel} host voice preview`;
            const guestPreviewAccessibilityLabel = guestPreviewUnavailable
              ? "Speaker voice preview unavailable"
              : `${guestPreviewLabel} speaker voice preview`;
            return (
              <>
          
          {/* Host Voice Selector */}
          <View style={styles.podcastSpeakerRow}>
            <View style={styles.podcastSpeakerLabel}>
              <Text style={[styles.podcastSpeakerTitle, { color: palette.textMuted }]}>Host</Text>
              <Text style={[styles.podcastSpeakerName, { color: palette.textPrimary }]}>
                {podcastHostVoiceId}
              </Text>
            </View>
            <Pressable
              style={[styles.podcastVoicePickerButton, { borderColor: palette.border }]}
              onPress={() => {
                const currentIndex = podcastVoices.indexOf(podcastHostVoiceId);
                const nextIndex = (currentIndex + 1) % podcastVoices.length;
                setHostVoice(podcastVoices[nextIndex]);
              }}
              accessibilityLabel="Change host voice"
              accessibilityHint={`Currently set to ${podcastHostVoiceId}`}
              testID="podcast-host-voice-picker"
            >
              <Text style={[styles.podcastVoicePickerText, { color: palette.accent }]}>Change</Text>
            </Pressable>
            <Pressable
              style={[
                styles.previewControlButton,
                { borderColor: palette.border },
                hostPreviewUnavailable ? styles.previewControlButtonDisabled : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={hostPreviewAccessibilityLabel}
              accessibilityHint={hostPreviewUnavailable ? "Preview sample is not available for this voice yet." : "Plays or stops this voice sample."}
              disabled={hostPreviewUnavailable}
              onPress={() => {
                void onPreviewVoice(podcastHostVoiceId);
              }}
              testID="podcast-host-preview"
            >
              <Text style={[styles.previewControlText, { color: hostPreviewUnavailable ? palette.textMuted : palette.accent }]}>
                {hostPreviewLabel}
              </Text>
            </Pressable>
          </View>

          {/* Guest/Speaker Voice Selector */}
          <View style={styles.podcastSpeakerRow}>
            <View style={styles.podcastSpeakerLabel}>
              <Text style={[styles.podcastSpeakerTitle, { color: palette.textMuted }]}>Speaker</Text>
              <Text style={[styles.podcastSpeakerName, { color: palette.textPrimary }]}>
                {podcastGuestVoiceId}
              </Text>
            </View>
            <Pressable
              style={[styles.podcastVoicePickerButton, { borderColor: palette.border }]}
              onPress={() => {
                const currentIndex = podcastVoices.indexOf(podcastGuestVoiceId);
                const nextIndex = (currentIndex + 1) % podcastVoices.length;
                setGuestVoice(podcastVoices[nextIndex]);
              }}
              accessibilityLabel="Change speaker voice"
              accessibilityHint={`Currently set to ${podcastGuestVoiceId}`}
              testID="podcast-guest-voice-picker"
            >
              <Text style={[styles.podcastVoicePickerText, { color: palette.accent }]}>Change</Text>
            </Pressable>
            <Pressable
              style={[
                styles.previewControlButton,
                { borderColor: palette.border },
                guestPreviewUnavailable ? styles.previewControlButtonDisabled : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={guestPreviewAccessibilityLabel}
              accessibilityHint={guestPreviewUnavailable ? "Preview sample is not available for this voice yet." : "Plays or stops this voice sample."}
              disabled={guestPreviewUnavailable}
              onPress={() => {
                void onPreviewVoice(podcastGuestVoiceId);
              }}
              testID="podcast-guest-preview"
            >
              <Text style={[styles.previewControlText, { color: guestPreviewUnavailable ? palette.textMuted : palette.accent }]}>
                {guestPreviewLabel}
              </Text>
            </Pressable>
          </View>
          {previewError ? (
            <Text style={[styles.previewErrorText, { color: palette.warning }]}>{previewError}</Text>
          ) : null}
              </>
            );
          })()}
        </View>
      )}

      <View
        style={[
          styles.modeSummaryCard,
          {
            backgroundColor: generationMode === "podcast" ? palette.accentMuted : palette.surfaceElevated,
            borderColor: generationMode === "podcast" ? palette.accent : palette.border,
          },
        ]}
      >
        <Text style={[styles.modeSummaryLabel, { color: generationMode === "podcast" ? palette.accent : palette.textMuted }]}>
          {modePreview.label}
        </Text>
        <Text style={[ui.bodyText, styles.modeSummaryBody, { color: palette.textPrimary }]}>
          {modePreview.body}
        </Text>
      </View>

      <Pressable style={[ui.primaryButton, { marginTop: spacing.lg }, isGenerating && { opacity: 0.7 }]} onPress={onGenerate} disabled={isGenerating}>
        {isGenerating ? <ActivityIndicator color="#000" /> : <Text style={ui.primaryButtonText}>Generate Episode</Text>}
      </Pressable>
    </View>
  );
}

function CacheReuseNotice({ notice, onOpenLibrary, onDismiss, palette, ui }: any) {
  const detailMessage = notice?.cacheHit?.detail?.trim() || notice?.detail?.trim() || "This post was already turned into an episode! You can find it in your library.";
  const refundMessage = notice?.cacheHit?.refund?.message ?? null;
  const libraryMessage = notice?.cacheHit?.libraryAdd?.message ?? null;

  return (
    <View style={[ui.card, { borderColor: palette.success }]}>
      <Text style={[ui.sectionTitle, { color: palette.success }]}>Already Generated</Text>
      <Text style={ui.bodyText}>{detailMessage}</Text>
      {(refundMessage || libraryMessage) && (
        <View style={styles.cacheReuseMeta}>
          {refundMessage ? <Text style={[ui.bodyText, styles.cacheReuseMetaLine]}>- {refundMessage}</Text> : null}
          {libraryMessage ? <Text style={[ui.bodyText, styles.cacheReuseMetaLine]}>- {libraryMessage}</Text> : null}
        </View>
      )}
      <Pressable style={[ui.primaryButton, { marginTop: spacing.md }]} onPress={onOpenLibrary}>
        <Text style={ui.primaryButtonText}>View Library</Text>
      </Pressable>
      <Pressable style={[ui.secondaryButton, { marginTop: spacing.sm }]} onPress={onDismiss}>
        <Text style={ui.secondaryButtonText}>Dismiss</Text>
      </Pressable>
    </View>
  );
}

function ActiveJobsSection({ activeJobs, ui }: any) {
  if (!activeJobs || activeJobs.length === 0) return null;
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Active Generations</Text>
      {activeJobs.map((job: any) => (
        <View key={job.id} style={styles.jobRow}>
          <ActivityIndicator size="small" color={colors.dark.accent} />
          <Text style={ui.bodyText} numberOfLines={1}>{job.canonicalUrl}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: 12,
    fontSize: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  errorText: {
    color: colors.dark.danger,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  redditSectionTitle: {
    marginTop: 0,
  },
  inlineBalanceContainer: {
    marginBottom: spacing.md,
  },
  inlineBalanceLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  inlineBalanceTotal: {
    fontSize: 22,
    fontWeight: "700",
    marginTop: spacing.xs,
  },
  inlineBalanceBreakdown: {
    marginTop: spacing.xs,
  },
  inlineBalanceHint: {
    marginTop: spacing.xs,
  },
  modeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  modeSummaryCard: {
    borderWidth: 1,
    borderRadius: 12,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  modeSummaryLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  modeSummaryBody: {
    marginTop: spacing.xs,
  },
  modeChip: {
    borderWidth: 1,
    borderColor: colors.dark.border,
    borderRadius: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.dark.textPrimary,
  },
  jobRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cacheReuseMeta: {
    marginTop: spacing.sm,
  },
  cacheReuseMetaLine: {
    marginTop: spacing.xs,
  },
  processingNotice: {
    marginTop: spacing.md,
  },
  podcastSpeakerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
    borderColor: colors.dark.border,
  },
  podcastSpeakerLabel: {
    flex: 1,
  },
  podcastSpeakerTitle: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  podcastSpeakerName: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: spacing.xs,
  },
  podcastVoicePickerButton: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginLeft: spacing.md,
  },
  podcastVoicePickerText: {
    fontSize: 12,
    fontWeight: "600",
  },
  previewControlButton: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginLeft: spacing.md,
  },
  previewControlText: {
    fontSize: 12,
    fontWeight: "600",
  },
  helperButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.md,
  },
  helperButtonText: {
    fontSize: 12,
    fontWeight: "600",
  },
  previewControlButtonDisabled: {
    opacity: 0.55,
  },
  previewErrorText: {
    marginTop: spacing.sm,
    fontSize: 12,
    fontWeight: "500",
  },
  narrationVoicesContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  narrationVoiceCard: {
    flex: 1,
    minWidth: "45%",
    borderWidth: 2,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  narrationVoiceLabel: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
  },
  narrationVoiceBadge: {
    fontSize: 11,
    fontWeight: "500",
    marginTop: spacing.xs,
  },
  narrationVoiceCheckmark: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
    top: -10,
    right: -10,
  },
});
