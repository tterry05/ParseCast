import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useReducer } from "react";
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

import { AlbumCard } from "@/src/components/ui/AlbumCard";
import { GenerationErrorNotice } from "@/src/components/ui/GenerationErrorNotice";
import { useGenerateAudio } from "@/src/features/generation";
import { useLibrary } from "@/src/features/library";
import { resolveAccountEntryRoute } from "@/src/features/auth";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { adminService, audioService, subredditIconService } from "@/src/services";
import { useAudioStore, useUserStore, useSystemStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import type {
  Episode,
  GenerateAudioRequest,
  GenerationJobCacheReusedResponse,
  GenerationJobListItem,
  GenerationMode,
  ProblemDetails,
  VoiceId,
} from "@/src/types";
import {
  createGenerationErrorUiState,
  normalizeRedditUrl,
  presentGenerationJobFailure,
  presentGenerationProblem,
  type GenerationErrorUiState,
} from "@/src/utils";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("home-screen");
const PRO_MONTHLY_GENERATION_LIMIT = 100;
const LIFETIME_GENERATION_LIMIT = 3;
export const HOME_AUTO_REFRESH_COOLDOWN_MS = 30 * 60 * 1000;
type HomeRoute = "/(tabs)/account" | "/(tabs)/settings" | "/(tabs)/index" | "/player" | "/(modals)/paywall";
const PAYWALL_ROUTE: HomeRoute = "/(modals)/paywall";

interface GenerationState {
  redditUrl: string;
  errorMessage: string | null;
  generationFailureNotice: GenerationFailureNotice | null;
  cacheReuseNotice: GenerationJobCacheReusedResponse | null;
  generationMode: GenerationMode;
  podcastHostVoiceId: VoiceId;
  podcastGuestVoiceId: VoiceId;
  isAutoRefreshing: boolean;
}

type GenerationAction =
  | { type: "SET_REDDIT_URL"; payload: string }
  | { type: "SET_ERROR_MESSAGE"; payload: string | null }
  | { type: "SET_FAILURE_NOTICE"; payload: GenerationFailureNotice | null }
  | { type: "SET_CACHE_REUSE_NOTICE"; payload: GenerationJobCacheReusedResponse | null }
  | { type: "SET_GENERATION_MODE"; payload: GenerationMode }
  | { type: "SET_HOST_VOICE"; payload: VoiceId }
  | { type: "SET_GUEST_VOICE"; payload: VoiceId }
  | { type: "SET_AUTO_REFRESHING"; payload: boolean }
  | { type: "RESET_FORM" };

function generationReducer(state: GenerationState, action: GenerationAction): GenerationState {
  switch (action.type) {
    case "SET_REDDIT_URL": return { ...state, redditUrl: action.payload };
    case "SET_ERROR_MESSAGE": return { ...state, errorMessage: action.payload };
    case "SET_FAILURE_NOTICE": return { ...state, generationFailureNotice: action.payload };
    case "SET_CACHE_REUSE_NOTICE": return { ...state, cacheReuseNotice: action.payload };
    case "SET_GENERATION_MODE": return { ...state, generationMode: action.payload };
    case "SET_HOST_VOICE": return { ...state, podcastHostVoiceId: action.payload };
    case "SET_GUEST_VOICE": return { ...state, podcastGuestVoiceId: action.payload };
    case "SET_AUTO_REFRESHING": return { ...state, isAutoRefreshing: action.payload };
    case "RESET_FORM": return { ...state, redditUrl: "", errorMessage: null, generationFailureNotice: null, cacheReuseNotice: null };
    default: return state;
  }
}

interface JobNotificationTracker {
  status: GenerationJobListItem["status"];
  shownForStatus: boolean;
}

interface GenerationFailureNotice {
  requestKey: string;
  requestPayload: GenerateAudioRequest | null;
  source: "submit" | "job";
  uiState: GenerationErrorUiState;
}

const generationModeOptions: Array<{ value: GenerationMode; label: string }> = [
  { value: "narration", label: "Narration" },
  { value: "podcast", label: "Podcast Mode (Experimental)" },
];

const podcastVoices: VoiceId[] = ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"];

function buildGenerationRequestKey(request: GenerateAudioRequest): string {
  return [
    request.mode ?? "narration",
    request.voiceId,
    request.podcastHostVoiceId ?? "none",
    request.podcastGuestVoiceId ?? "none",
    request.confirmVoiceVariant === true ? "confirm" : "default",
    request.redditUrl.trim().toLowerCase(),
  ].join(":");
}

function resolveFallbackPodcastGuestVoice(hostVoice: VoiceId): VoiceId {
  return hostVoice === "Kore" ? "Puck" : "Kore";
}

function describeGenerationMode(mode: GenerationMode, hostVoiceId: VoiceId, guestVoiceId: VoiceId): { label: string; body: string } {
  if (mode === "podcast") {
    return {
      label: "Podcast ready",
      body: `Podcast mode will queue a two-voice episode using ${hostVoiceId} and ${guestVoiceId}.`,
    };
  }

  return {
    label: "Narration ready",
    body: `Narration mode will queue a single-voice episode using ${hostVoiceId}.`,
  };
}

function buildRetryRequestFromGenerationJob(job: GenerationJobListItem): GenerateAudioRequest {
  if (job.generationMode === "podcast") {
    const hostVoice = job.podcastHostVoiceId ?? job.requestedVoiceId;
    const guestVoice = job.podcastGuestVoiceId ?? resolveFallbackPodcastGuestVoice(hostVoice);
    return {
      redditUrl: job.canonicalUrl,
      voiceId: job.requestedVoiceId,
      mode: "podcast",
      podcastHostVoiceId: hostVoice,
      podcastGuestVoiceId: guestVoice,
      requestId: `mobile-job-retry-${Date.now()}`,
    };
  }
  return {
    redditUrl: job.canonicalUrl,
    voiceId: job.requestedVoiceId,
    mode: "narration",
    requestId: `mobile-job-retry-${Date.now()}`,
  };
}

function mapCacheReusedResponseToEpisode(response: GenerationJobCacheReusedResponse): Episode {
  const episode = response.episode;
  return {
    id: episode.id,
    redditUrl: episode.canonicalUrl,
    redditUrlHash: episode.redditUrlHash,
    subreddit: episode.subreddit,
    title: episode.title,
    sourcePostId: episode.sourcePostId,
    sourceAuthor: episode.sourceAuthor,
    audioUrl: episode.audioUrl,
    audioMimeType: episode.audioMimeType,
    durationSeconds: episode.durationSeconds,
    voiceId: episode.voiceId,
    generationMode: episode.generationMode,
    podcastHostVoiceId: episode.podcastHostVoiceId,
    podcastGuestVoiceId: episode.podcastGuestVoiceId,
    generationModel: episode.generationModel,
    generationPromptVersion: episode.generationPromptVersion,
    createdAt: episode.createdAt,
  };
}

function sanitizeInput(value: string): string {
  return value.trim();
}

function truncateTitle(title: string): string {
  return title.length > 54 ? `${title.slice(0, 53).trimEnd()}…` : title;
}

function trimSubredditLabel(subreddit: string): string {
  if (!subreddit) return "r/unknown";
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

function resolveGreetingByLocalHour(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Good night";
}

export function shouldRunAutoRefresh(lastAutoRefreshAtMs: number | null, nowMs: number): boolean {
  if (lastAutoRefreshAtMs === null) return true;
  return nowMs - lastAutoRefreshAtMs >= HOME_AUTO_REFRESH_COOLDOWN_MS;
}

function navigateWithLogging(route: HomeRoute | string, source: string): void {
  logger.debug("navigation.tap", { source, targetRoute: route });
  router.push(route as never);
}

function isEntitlementPaywallProblem(problem: ProblemDetails | null): boolean {
  if (!problem || problem.status !== 402) return false;
  const reason = problem.entitlement?.reason;
  if (reason === "no_trial" || reason === "no_credits" || reason === "not_premium" || reason === "device_trial_exhausted") return true;
  const normalized = `${problem.title} ${problem.detail ?? ""} ${problem.type}`.toLowerCase();
  return normalized.includes("premium") || normalized.includes("credit") || normalized.includes("trial") || normalized.includes("entitlement") || normalized.includes("paywall");
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  
  const voicePreference = useUserStore((state) => state.voicePreference);
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountRoute = resolveAccountEntryRoute(accountTabEnabled);

  const { episodes, refresh: refreshLibrary, pendingGenerations: activeJobs } = useLibrary();
  const { loading: isGenerating, generate } = useGenerateAudio();

  const [state, dispatch] = useReducer(generationReducer, {
    redditUrl: "",
    errorMessage: null,
    generationFailureNotice: null,
    cacheReuseNotice: null,
    generationMode: "narration",
    podcastHostVoiceId: voicePreference,
    podcastGuestVoiceId: voicePreference === "Kore" ? "Puck" : "Kore",
    isAutoRefreshing: false,
  });

  useEffect(() => {
    const nextGuestVoice = resolveFallbackPodcastGuestVoice(voicePreference);
    if (state.podcastHostVoiceId !== voicePreference) {
      dispatch({ type: "SET_HOST_VOICE", payload: voicePreference });
    }
    if (state.podcastGuestVoiceId !== nextGuestVoice) {
      dispatch({ type: "SET_GUEST_VOICE", payload: nextGuestVoice });
    }
  }, [state.podcastGuestVoiceId, state.podcastHostVoiceId, voicePreference]);

  const lastSubmittedGenerateRequestRef = useRef<GenerateAudioRequest | null>(null);
  const generationRetryAttemptsRef = useRef<Map<string, number>>(new Map());
  const jobNotificationStateRef = useRef<Map<string, JobNotificationTracker>>(new Map());
  const submitGenerationRequestRef = useRef<((payload: GenerateAudioRequest, isRetry: boolean) => Promise<boolean>) | null>(null);

  const submitGenerationRequest = useCallback(async (requestPayload: GenerateAudioRequest, isRetry: boolean) => {
    if (submitGenerationRequestRef.current) {
      return await submitGenerationRequestRef.current(requestPayload, isRetry);
    }
    return false;
  }, []);

  useEffect(() => {
    submitGenerationRequestRef.current = async (requestPayload: GenerateAudioRequest, isRetry: boolean) => {
      const requestKey = buildGenerationRequestKey(requestPayload);
      lastSubmittedGenerateRequestRef.current = requestPayload;
      if (!isRetry) generationRetryAttemptsRef.current.set(requestKey, 0);

      dispatch({ type: "SET_ERROR_MESSAGE", payload: null });
      dispatch({ type: "SET_FAILURE_NOTICE", payload: null });
      dispatch({ type: "SET_CACHE_REUSE_NOTICE", payload: null });

      const result = await generate(requestPayload);
      if (result.outcome === "queued") {
        dispatch({ type: "SET_CACHE_REUSE_NOTICE", payload: null });
        lastSubmittedGenerateRequestRef.current = null;
        logger.info("generation.request.completed", { requestKey, isRetry });
        dispatch({ type: "SET_REDDIT_URL", payload: "" });
        router.push("/(tabs)/library");
        return true;
      }

      if (result.outcome === "cache_reused" && result.response?.outcome === "cache_reused") {
        if (!isRetry) generationRetryAttemptsRef.current.delete(requestKey);
        lastSubmittedGenerateRequestRef.current = null;
        dispatch({ type: "SET_FAILURE_NOTICE", payload: null });
        dispatch({ type: "SET_ERROR_MESSAGE", payload: null });
        dispatch({ type: "SET_CACHE_REUSE_NOTICE", payload: result.response });
        dispatch({ type: "SET_REDDIT_URL", payload: "" });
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
    };
  }, [generate, submitGenerationRequest]);

  const handleGeneratePress = useCallback(async () => {
    const cleanUrl = state.redditUrl.trim();
    if (cleanUrl.length === 0) {
      dispatch({ type: "SET_ERROR_MESSAGE", payload: "Please enter a valid Reddit URL." });
      return;
    }
    const isPodcastMode = state.generationMode === "podcast";
    const requestPayload: GenerateAudioRequest = {
      redditUrl: cleanUrl,
      voiceId: isPodcastMode ? state.podcastHostVoiceId : voicePreference,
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
  }, [state.redditUrl, state.generationMode, state.podcastHostVoiceId, state.podcastGuestVoiceId, voicePreference, submitGenerationRequest]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView
        style={ui.screen}
        contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xxxl }]}
        contentInsetAdjustmentBehavior="automatic"
      >
        <GreetingHeader profile={profile} ui={ui} />

        {isAnonymous && !readOnlyModeEnabled && (
          <AuthCtaCard accountRoute={accountRoute} ui={ui} />
        )}

        <GenerationForm
          redditUrl={state.redditUrl}
          setRedditUrl={(val: string) => dispatch({ type: "SET_REDDIT_URL", payload: val })}
          isGenerating={isGenerating}
          onGenerate={handleGeneratePress}
          errorMessage={state.errorMessage}
          generationMode={state.generationMode}
          setGenerationMode={(val: GenerationMode) => dispatch({ type: "SET_GENERATION_MODE", payload: val })}
          podcastHostVoiceId={state.podcastHostVoiceId}
          setHostVoice={(val: VoiceId) => dispatch({ type: "SET_HOST_VOICE", payload: val })}
          podcastGuestVoiceId={state.podcastGuestVoiceId}
          setGuestVoice={(val: VoiceId) => dispatch({ type: "SET_GUEST_VOICE", payload: val })}
          palette={palette}
          ui={ui}
        />

        {state.cacheReuseNotice && (
          <CacheReuseNotice
            notice={state.cacheReuseNotice}
            onOpenLibrary={() => router.push("/(tabs)/library")}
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

function GreetingHeader({ profile, ui }: any) {
  const greeting = useMemo(() => resolveGreetingByLocalHour(), []);
  return (
    <View style={ui.heroCard}>
      <Text style={ui.heroTitle}>{greeting}{profile?.email ? `, ${profile.email.split("@")[0]}` : ""}</Text>
      <Text style={ui.heroSubtitle}>Paste a Reddit link to generate a new audio episode.</Text>
    </View>
  );
}

function AuthCtaCard({ accountRoute, ui }: any) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Sync your library</Text>
      <Text style={ui.bodyText}>Sign in to access your episodes on any device.</Text>
      <Pressable style={ui.primaryButton} onPress={() => router.push(accountRoute)}>
        <Text style={ui.primaryButtonText}>Sign In</Text>
      </Pressable>
    </View>
  );
}

function GenerationForm({ redditUrl, setRedditUrl, isGenerating, onGenerate, errorMessage, generationMode, setGenerationMode, podcastHostVoiceId, setHostVoice, podcastGuestVoiceId, setGuestVoice, palette, ui }: any) {
  const modePreview = describeGenerationMode(generationMode, podcastHostVoiceId, podcastGuestVoiceId);

  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Reddit Link</Text>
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
  return (
    <View style={[ui.card, { borderColor: palette.success }]}>
      <Text style={[ui.sectionTitle, { color: palette.success }]}>Already Generated</Text>
      <Text style={ui.bodyText}>This post was already turned into an episode! You can find it in your library.</Text>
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
});
