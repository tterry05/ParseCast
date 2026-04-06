import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { colors, spacing, type AppPalette } from "@/src/theme";
import type {
  Episode,
  GenerateAudioRequest,
  ProblemDetails,
  GenerationJobListItem,
  GenerationMode,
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
    request.redditUrl.trim().toLowerCase(),
  ].join(":");
}

function resolveFallbackPodcastGuestVoice(hostVoice: VoiceId): VoiceId {
  return hostVoice === "Kore" ? "Puck" : "Kore";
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

function sanitizeInput(value: string): string {
  return value.trim();
}

function truncateTitle(title: string): string {
  return title.length > 54 ? `${title.slice(0, 53).trimEnd()}…` : title;
}

function trimSubredditLabel(subreddit: string): string {
  if (!subreddit) {
    return "r/unknown";
  }
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

function resolveGreetingByLocalHour(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return "Good morning";
  }
  if (hour >= 12 && hour < 17) {
    return "Good afternoon";
  }
  if (hour >= 17 && hour < 21) {
    return "Good evening";
  }
  return "Good night";
}

export function shouldRunAutoRefresh(lastAutoRefreshAtMs: number | null, nowMs: number): boolean {
  if (lastAutoRefreshAtMs === null) {
    return true;
  }
  return nowMs - lastAutoRefreshAtMs >= HOME_AUTO_REFRESH_COOLDOWN_MS;
}

function navigateWithLogging(route: HomeRoute | string, source: string): void {
  logger.debug("navigation.tap", {
    source,
    targetRoute: route,
  });
  router.push(route as never);
}

function isEntitlementPaywallProblem(problem: ProblemDetails | null): boolean {
  if (!problem || problem.status !== 402) {
    return false;
  }
  const reason = problem.entitlement?.reason;
  if (
    reason === "no_trial" ||
    reason === "no_credits" ||
    reason === "not_premium" ||
    reason === "device_trial_exhausted"
  ) {
    return true;
  }
  const normalizedMessage = `${problem.title} ${problem.detail ?? ""} ${problem.type}`.toLowerCase();
  return (
    normalizedMessage.includes("premium") ||
    normalizedMessage.includes("credit") ||
    normalizedMessage.includes("trial") ||
    normalizedMessage.includes("entitlement") ||
    normalizedMessage.includes("paywall")
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [redditUrl, setRedditUrl] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [generationFailureNotice, setGenerationFailureNotice] = useState<GenerationFailureNotice | null>(null);
  const [generationMode, setGenerationMode] = useState<GenerationMode>("narration");
  const [podcastHostVoice, setPodcastHostVoice] = useState<VoiceId>("Puck");
  const [podcastGuestVoice, setPodcastGuestVoice] = useState<VoiceId>("Kore");

  const lastAutoRefreshAtRef = useRef<number | null>(null);
  const pendingNotificationsRef = useRef<Map<string, JobNotificationTracker>>(new Map());
  const latestJobsPollRef = useRef<string | null>(null);
  const hasHydratedJobTrackerRef = useRef(false);
  const lastPaywallProblemRef = useRef<string | null>(null);
  const generationRetryAttemptsRef = useRef<Map<string, number>>(new Map());
  const lastSubmittedGenerateRequestRef = useRef<GenerateAudioRequest | null>(null);

  const voicePreference = useUserStore((state) => state.voicePreference);
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const isGenerationLocked = useSystemStore((state) => state.isGenerationLocked);
  const lockdownReason = useSystemStore((state) => state.lockdownReason);
  const setGenerationLockdown = useSystemStore((state) => state.setGenerationLockdown);
  const accountRoute = resolveAccountEntryRoute(accountTabEnabled);

  const navigateToAccountFlow = useCallback(() => {
    navigateWithLogging(accountRoute, "home.auth-cta");
  }, [accountRoute]);

  const openPaywall = useCallback((source: string) => {
    navigateWithLogging(PAYWALL_ROUTE, source);
  }, []);

  const { loading, problem, statusMessage, generate } = useGenerateAudio();
  const { episodes, refresh: refreshLibrary } = useLibrary();
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);

  const featuredEpisodes = episodes.slice(0, 5);
  const activeValidationErrorMessage = errorMessage;
  const greetingMessage = resolveGreetingByLocalHour();
  const isProUser = profile?.planTier === "pro";

  const trialGenerationsRemaining = Math.max(0, profile?.trialGenerationsRemaining ?? 0);
  const proMonthlyGenerationsRemaining = Math.max(
    0,
    profile?.subscriptionCredits ?? PRO_MONTHLY_GENERATION_LIMIT
  );
  const generationSummaryText = isProUser
    ? `Pro ${proMonthlyGenerationsRemaining}/${PRO_MONTHLY_GENERATION_LIMIT} generations left this month`
    : isAnonymous
      ? `${LIFETIME_GENERATION_LIMIT} lifetime generations`
      : `${trialGenerationsRemaining} trial generation${trialGenerationsRemaining === 1 ? "" : "s"} remaining`;

  useEffect(() => {
    if (!problem) {
      lastPaywallProblemRef.current = null;
      return;
    }

    if (!isEntitlementPaywallProblem(problem)) {
      return;
    }

    const problemKey = `${problem.type}:${problem.status}:${problem.entitlement?.reason ?? "none"}:${problem.detail ?? ""}`;
    if (lastPaywallProblemRef.current === problemKey) {
      return;
    }

    lastPaywallProblemRef.current = problemKey;
    openPaywall("home.generate.entitlement-denied");
  }, [openPaywall, problem]);

  const handleGenerationModeSelection = useCallback(
    (nextMode: GenerationMode) => {
      setGenerationMode(nextMode);
      setErrorMessage(null);
      setGenerationFailureNotice(null);
    },
    []
  );

  const submitGenerationRequest = useCallback(
    async (requestPayload: GenerateAudioRequest, isRetry: boolean) => {
      const requestKey = buildGenerationRequestKey(requestPayload);
      lastSubmittedGenerateRequestRef.current = requestPayload;
      if (!isRetry) {
        generationRetryAttemptsRef.current.set(requestKey, 0);
      }

      setGenerationFailureNotice(null);
      const success = await generate(requestPayload);
      if (success) {
        if (!isRetry) {
          generationRetryAttemptsRef.current.delete(requestKey);
        }
        lastSubmittedGenerateRequestRef.current = null;
        logger.info("generation.request.completed", {
          requestKey,
          isRetry,
        });
        setRedditUrl("");
        router.push("/(tabs)/library");
      } else {
        logger.warn("generation.request.failed", {
          requestKey,
          isRetry,
        });
      }

      return success;
    },
    [generate]
  );

  useEffect(() => {
    if (!problem || isEntitlementPaywallProblem(problem)) {
      return;
    }

    const requestPayload = lastSubmittedGenerateRequestRef.current;
    const requestKey = requestPayload ? buildGenerationRequestKey(requestPayload) : `${problem.type}:${problem.status}`;
    const retryAttempts = generationRetryAttemptsRef.current.get(requestKey) ?? 0;
    const presentation = presentGenerationProblem(problem);
    const uiState = createGenerationErrorUiState(presentation, {
      retryAttempted: retryAttempts > 0,
      retryable: true,
    });

    logger.warn("generation.submit.failure.notice", {
      requestKey,
      retryAttempts,
      status: problem.status,
      problemType: problem.type,
      errorKind: presentation.kind,
    });
    if (uiState.showReportIssue) {
      logger.warn("generation.submit.failure.retry-exhausted", {
        requestKey,
        retryAttempts,
        status: problem.status,
        problemType: problem.type,
        errorKind: presentation.kind,
      });
    }

    setGenerationFailureNotice({
      requestKey,
      requestPayload,
      source: "submit",
      uiState,
    });
  }, [problem]);

  const handleRetryGenerationFailure = useCallback(async () => {
    const activeNotice = generationFailureNotice;
    if (!activeNotice) {
      logger.debug("generation.retry.ignored", {
        reason: "missing-active-notice",
      });
      return;
    }

    if (!activeNotice.uiState.canRetry) {
      logger.debug("generation.retry.ignored", {
        reason: "retry-not-allowed",
        source: activeNotice.source,
        requestKey: activeNotice.requestKey,
      });
      return;
    }

    if (!activeNotice.requestPayload) {
      logger.warn("generation.retry.ignored", {
        reason: "missing-request-payload",
        source: activeNotice.source,
        requestKey: activeNotice.requestKey,
      });
      return;
    }

    const currentAttempts = generationRetryAttemptsRef.current.get(activeNotice.requestKey) ?? 0;
    if (currentAttempts >= 1) {
      logger.debug("generation.retry.ignored", {
        reason: "retry-limit-reached",
        source: activeNotice.source,
        requestKey: activeNotice.requestKey,
        currentAttempts,
      });
      return;
    }

    generationRetryAttemptsRef.current.set(activeNotice.requestKey, currentAttempts + 1);
    logger.info("generation.retry.requested", {
      source: activeNotice.source,
      requestKey: activeNotice.requestKey,
      previousAttempts: currentAttempts,
    });

    await submitGenerationRequest(
      {
        ...activeNotice.requestPayload,
        requestId: `mobile-retry-${Date.now()}`,
      },
      true
    );
  }, [generationFailureNotice, submitGenerationRequest]);

  const handleReportIssuePress = useCallback(() => {
    logger.info("generation.report-issue.tap", {
      source: generationFailureNotice?.source ?? "unknown",
      requestKey: generationFailureNotice?.requestKey ?? null,
      errorKind: generationFailureNotice?.uiState.kind ?? null,
    });
    navigateWithLogging("/(modals)/report-issue?source=generation_error", "home.generate.report-issue");
  }, [generationFailureNotice]);

  const checkLockdownStatus = useCallback(async () => {
    const result = await adminService.getLockdownStatus();
    if (result.error) {
      return;
    }

    const { isLocked, reason } = result.data;
    if (isLocked) {
      setGenerationLockdown(true, reason);
      logger.warn("generation.lockdown.active", {
        reason: reason ?? "no-reason-provided",
      });
    } else {
      setGenerationLockdown(false);
    }
  }, [setGenerationLockdown]);

  useFocusEffect(
    useCallback(() => {
      const nowMs = Date.now();
      if (!shouldRunAutoRefresh(lastAutoRefreshAtRef.current, nowMs)) {
        return;
      }

      lastAutoRefreshAtRef.current = nowMs;
      void refreshLibrary();
      void checkLockdownStatus();
    }, [checkLockdownStatus, refreshLibrary])
  );

  useEffect(() => {
    let cancelled = false;
    const pollJobs = async () => {
      const requestToken = `jobs-${Date.now()}`;
      latestJobsPollRef.current = requestToken;
      const result = await audioService.listGenerationJobs({
        statuses: ["pending", "in_progress", "succeeded", "failed"],
        limit: 25,
      });

      if (cancelled || latestJobsPollRef.current !== requestToken || result.error) {
        return;
      }

      const jobs = result.data.jobs;
      const isInitialJobHydration = !hasHydratedJobTrackerRef.current;
      const seenJobIds = new Set<string>();
      for (const job of jobs) {
        seenJobIds.add(job.id);
        const tracker = pendingNotificationsRef.current.get(job.id);
        if (!tracker) {
          const suppressTerminalAlert =
            isInitialJobHydration && (job.status === "succeeded" || job.status === "failed");
          pendingNotificationsRef.current.set(job.id, {
            status: job.status,
            shownForStatus: suppressTerminalAlert,
          });
          continue;
        }

        if (tracker.status === job.status) {
          continue;
        }

        tracker.status = job.status;
        tracker.shownForStatus = false;
        pendingNotificationsRef.current.set(job.id, tracker);
      }

      for (const trackedJobId of pendingNotificationsRef.current.keys()) {
        if (!seenJobIds.has(trackedJobId)) {
          pendingNotificationsRef.current.delete(trackedJobId);
        }
      }

      hasHydratedJobTrackerRef.current = true;

      for (const job of jobs) {
        const tracker = pendingNotificationsRef.current.get(job.id);
        if (!tracker || tracker.shownForStatus) {
          continue;
        }

        if (job.status === "succeeded" && job.episodeId) {
          tracker.shownForStatus = true;
          pendingNotificationsRef.current.set(job.id, tracker);
          Alert.alert(
            "Episode ready",
            `Your ${job.generationMode === "podcast" ? "Podcast Mode" : "narration"} episode is ready in Library.`
          );
          void refreshLibrary();
          continue;
        }

        if (job.status === "failed") {
          tracker.shownForStatus = true;
          pendingNotificationsRef.current.set(job.id, tracker);
          const retryRequestPayload = buildRetryRequestFromGenerationJob(job);
          const requestKey = buildGenerationRequestKey(retryRequestPayload);
          const retryAttempts = generationRetryAttemptsRef.current.get(requestKey) ?? 0;
          const presentation = presentGenerationJobFailure(job.errorMessage);
          const uiState = createGenerationErrorUiState(presentation, {
            retryAttempted: retryAttempts > 0,
            retryable: job.retryable,
          });

          logger.warn("generation.job.failed.notice", {
            jobId: job.id,
            requestKey,
            retryable: job.retryable,
            retryAttempts,
            errorKind: presentation.kind,
            rawDetail: presentation.rawDetail,
          });
          if (uiState.showReportIssue) {
            logger.warn("generation.job.failed.retry-exhausted", {
              jobId: job.id,
              requestKey,
              retryable: job.retryable,
              retryAttempts,
              errorKind: presentation.kind,
            });
          }

          setGenerationFailureNotice({
            requestKey,
            requestPayload: retryRequestPayload,
            source: "job",
            uiState,
          });
        }
      }
    };

    void pollJobs();
    const interval = setInterval(() => {
      void pollJobs();
    }, 10_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [refreshLibrary]);

  const handleGeneratePress = useCallback(async () => {
    const trimmedUrl = sanitizeInput(redditUrl);
    setGenerationFailureNotice(null);
    if (trimmedUrl.length === 0) {
      setErrorMessage("Paste a Reddit link, /r/... path, or a post ID to continue.");
      return;
    }

    if (isGenerationLocked) {
      const message = lockdownReason
        ? `Audio generation is temporarily paused. ${lockdownReason}`
        : "Audio generation is temporarily paused. Please try again later.";
      setErrorMessage(message);
      return;
    }

    try {
      normalizeRedditUrl(trimmedUrl);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Invalid Reddit URL.");
      return;
    }

    if (generationMode === "podcast" && podcastHostVoice === podcastGuestVoice) {
      setErrorMessage("Choose different voices for host and guest.");
      return;
    }

    setErrorMessage(null);
    const requestPayload: GenerateAudioRequest = {
      redditUrl: trimmedUrl,
      voiceId: voicePreference,
      mode: generationMode,
      ...(generationMode === "podcast"
        ? {
            podcastHostVoiceId: podcastHostVoice,
            podcastGuestVoiceId: podcastGuestVoice,
          }
        : {}),
      requestId: `mobile-${Date.now()}`,
    };
    await submitGenerationRequest(requestPayload, false);
  }, [
    generationMode,
    isGenerationLocked,
    lockdownReason,
    podcastGuestVoice,
    podcastHostVoice,
    redditUrl,
    submitGenerationRequest,
    voicePreference,
  ]);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + 146,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{greetingMessage}</Text>
            <Text style={styles.subGreeting}>
              {isAnonymous ? "Sign in to save your stories." : "Your stories are synced to your account."}
            </Text>
          </View>
        </View>

        {isAnonymous && !readOnlyModeEnabled ? (
          <View style={styles.authCtaSection}>
            <Text style={styles.authCtaTitle}>Sign in to keep your stories synced</Text>
            <Text style={styles.authCtaBody}>Create an account to keep your stories synced across devices.</Text>
            <View style={styles.authCtaActionRow}>
              <Pressable style={styles.authCtaPrimaryButton} onPress={navigateToAccountFlow}>
                <Text style={styles.authCtaPrimaryButtonLabel}>Sign In</Text>
              </Pressable>
              <Pressable style={styles.authCtaSecondaryButton} onPress={navigateToAccountFlow}>
                <Text style={styles.authCtaSecondaryButtonLabel}>Create Account</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.createSection}>
          <Text style={styles.createTitle}>Turn Reddit into audio</Text>
          <View style={styles.modeToggleRow}>
            {generationModeOptions.map((option) => {
              const active = generationMode === option.value;
              return (
                <Pressable
                  key={option.value}
                  style={[styles.modeToggleButton, active ? styles.modeToggleButtonActive : null]}
                  onPress={() => {
                    handleGenerationModeSelection(option.value);
                  }}
                >
                  <Text style={[styles.modeToggleLabel, active ? styles.modeToggleLabelActive : null]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {generationMode === "podcast" ? (
            <View style={styles.podcastInfoCard}>
              <Text style={styles.podcastInfoTitle}>What is Podcast Mode?</Text>
              <Text style={styles.podcastInfoBody}>
                Podcast Mode rewrites the post into a two-speaker episode with an AI host and guest storyteller.
              </Text>
              <Text style={styles.podcastInfoBody}>
                Podcast Mode is experimental and available without an ad unlock. Generation limits still follow your
                account entitlement.
              </Text>
              <View style={styles.voiceSelectorRow}>
                <Text style={styles.voiceSelectorLabel}>Host</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.voiceChipRow}>
                  {podcastVoices.map((voice) => {
                    const active = podcastHostVoice === voice;
                    return (
                      <Pressable
                        key={`host-${voice}`}
                        style={[styles.voiceChip, active ? styles.voiceChipActive : null]}
                        onPress={() => setPodcastHostVoice(voice)}
                      >
                        <Text style={[styles.voiceChipLabel, active ? styles.voiceChipLabelActive : null]}>{voice}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
              <View style={styles.voiceSelectorRow}>
                <Text style={styles.voiceSelectorLabel}>Guest</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.voiceChipRow}>
                  {podcastVoices.map((voice) => {
                    const active = podcastGuestVoice === voice;
                    return (
                      <Pressable
                        key={`guest-${voice}`}
                        style={[styles.voiceChip, active ? styles.voiceChipActive : null]}
                        onPress={() => setPodcastGuestVoice(voice)}
                      >
                        <Text style={[styles.voiceChipLabel, active ? styles.voiceChipLabelActive : null]}>{voice}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          ) : null}
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            keyboardVerticalOffset={insets.bottom + 92}
          >
            <View style={styles.inputContainer}>
              <TextInput
                placeholder="Reddit URL, /r/subreddit/s/id, or post ID"
                placeholderTextColor={palette.textMuted}
                style={styles.input}
                value={redditUrl}
                onChangeText={(value) => {
                  setRedditUrl(value);
                  setErrorMessage(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                blurOnSubmit={false}
                onSubmitEditing={() => void handleGeneratePress()}
              />
              <Pressable
                style={[styles.goButton, loading ? styles.goButtonDisabled : null]}
                onPress={() => void handleGeneratePress()}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#000000" size="small" />
                ) : (
                  <Text style={styles.goButtonText}>Go</Text>
                )}
              </Pressable>
            </View>
          </KeyboardAvoidingView>

          <Text style={styles.inputHint}>
            Works with full links, short `redd.it` links, `/r/.../s/...`, or just the post ID.
          </Text>

          <View style={styles.metaRow}>
            <Text style={styles.metaChip}>Voice {voicePreference}</Text>
            <Text style={styles.metaChip}>{generationSummaryText}</Text>
          </View>

          {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
          {activeValidationErrorMessage ? <Text style={styles.errorText}>{activeValidationErrorMessage}</Text> : null}
          {generationFailureNotice ? (
            <GenerationErrorNotice
              title={generationFailureNotice.uiState.title}
              message={generationFailureNotice.uiState.message}
              canRetry={generationFailureNotice.uiState.canRetry}
              showReportIssue={generationFailureNotice.uiState.showReportIssue}
              onRetry={() => {
                void handleRetryGenerationFailure();
              }}
              onReportIssue={handleReportIssuePress}
              retryBusy={loading}
            />
          ) : null}
        </View>

        <Text style={styles.inlineSectionTitle}>Featured from your library</Text>
        <ScrollView horizontal contentContainerStyle={styles.horizontalList} showsHorizontalScrollIndicator={false}>
          {featuredEpisodes.length === 0 ? (
            <Text style={styles.blockHint}>Generate and save an episode to build this section.</Text>
          ) : (
            featuredEpisodes.map((episode) => (
              <HomeAlbumCard
                key={episode.id}
                episode={episode}
                onPress={() => {
                  setCurrentEpisode(episode);
                  router.push("/player");
                }}
              />
            ))
          )}
        </ScrollView>

      </ScrollView>

      {loading && (
        <View style={styles.loadingOverlay}>
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={styles.loadingTitle}>Generating Audio</Text>
            <Text style={styles.loadingStatus}>{statusMessage}</Text>
          </View>
        </View>
      )}
    </View>
  );
}

interface HomeAlbumCardProps {
  episode: Episode;
  onPress: () => void;
}

function HomeAlbumCard({ episode, onPress }: HomeAlbumCardProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void subredditIconService.getIconUrl(episode.subreddit).then((url) => {
        if (isMounted) {
          setIconUrl(url);
        }
      });
      return () => {
        isMounted = false;
      };
    }, [episode.subreddit])
  );

  return (
    <AlbumCard
      title={truncateTitle(episode.title)}
      subtitle={trimSubredditLabel(episode.subreddit)}
      imageUrl={iconUrl}
      onPress={onPress}
      size={136}
    />
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    screen: {
      backgroundColor: palette.background,
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: spacing.md,
    },
    header: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.md,
    },
    greeting: {
      color: palette.textPrimary,
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.6,
    },
    subGreeting: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
    authCtaSection: {
      backgroundColor: palette.surface,
      borderRadius: 14,
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    authCtaTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
    },
    authCtaBody: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
    authCtaActionRow: {
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    authCtaPrimaryButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      flex: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: spacing.sm,
    },
    authCtaPrimaryButtonLabel: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
    },
    authCtaSecondaryButton: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      flex: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: spacing.sm,
    },
    authCtaSecondaryButtonLabel: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
    },
    createSection: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 16,
      marginBottom: spacing.lg,
      padding: spacing.md,
    },
    createTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "700",
      marginBottom: spacing.sm,
    },
    modeToggleRow: {
      flexDirection: "row",
      gap: spacing.xs,
      marginBottom: spacing.sm,
    },
    modeToggleButton: {
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    modeToggleButtonActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    modeToggleLabel: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    modeToggleLabelActive: {
      color: palette.textPrimary,
    },
    podcastInfoCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.sm,
    },
    podcastInfoTitle: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "800",
    },
    podcastInfoBody: {
      color: palette.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      marginTop: spacing.xxs,
    },
    voiceSelectorRow: {
      marginTop: spacing.sm,
    },
    voiceSelectorLabel: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      marginBottom: spacing.xxs,
      textTransform: "uppercase",
    },
    voiceChipRow: {
      gap: spacing.xs,
      paddingVertical: spacing.xxs,
    },
    voiceChip: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    voiceChipActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    voiceChipLabel: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "700",
    },
    voiceChipLabelActive: {
      color: palette.textPrimary,
    },
    inputContainer: {
      alignItems: "center",
      backgroundColor: palette.background,
      borderRadius: 12,
      flexDirection: "row",
      padding: spacing.xxs,
    },
    input: {
      color: palette.textPrimary,
      flex: 1,
      fontSize: 14,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    goButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      height: 40,
      justifyContent: "center",
      width: 52,
    },
    goButtonDisabled: {
      opacity: 0.55,
    },
    goButtonText: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    metaRow: {
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    metaChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    statusText: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: spacing.sm,
    },
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "center",
      zIndex: 1000,
    },
    loadingCard: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderRadius: 20,
      gap: spacing.md,
      padding: spacing.xl,
      shadowColor: "#000",
      shadowOffset: { height: 4, width: 0 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      width: "80%",
    },
    loadingTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "800",
      textAlign: "center",
    },
    loadingStatus: {
      color: palette.textSecondary,
      fontSize: 14,
      fontWeight: "500",
      textAlign: "center",
    },
    inputHint: {
      color: palette.textMuted,
      fontSize: 12,
      lineHeight: 18,
      marginTop: spacing.xs,
    },
    inlineSectionTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "800",
      marginBottom: spacing.xs,
      marginTop: spacing.md,
    },
    errorText: {
      color: palette.danger,
      fontSize: 12,
      marginTop: spacing.xs,
    },
    blockHint: {
      color: palette.textSecondary,
      fontSize: 14,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    horizontalList: {
      alignItems: "center",
      minHeight: 164,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
  });
