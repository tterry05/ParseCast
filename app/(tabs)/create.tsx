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
import { useGenerateAudio } from "@/src/features/generation";
import { useLibrary, useSaveToLibrary } from "@/src/features/library";
import { resolveAccountEntryRoute } from "@/src/features/auth";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { audioService, subredditIconService } from "@/src/services";
import { showRewardedAd } from "@/src/services/monetization";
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
import { normalizeRedditUrl } from "@/src/utils";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("home-screen");
const GENERATION_REWARD_FALLBACK_CHARS = 5000;
const GENERATION_REWARD_NEAR_LIMIT_THRESHOLD_CHARS = 5000;
export const HOME_AUTO_REFRESH_COOLDOWN_MS = 30 * 60 * 1000;
type HomeRoute = "/(tabs)/account" | "/(tabs)/settings" | "/(tabs)/index" | "/player" | "/(modals)/paywall";
const PAYWALL_ROUTE: HomeRoute = "/(modals)/paywall";

interface JobNotificationTracker {
  status: GenerationJobListItem["status"];
  shownForStatus: boolean;
}

const generationModeOptions: Array<{ value: GenerationMode; label: string }> = [
  { value: "narration", label: "Narration" },
  { value: "podcast", label: "Podcast Mode" },
];

const podcastVoices: VoiceId[] = ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"];
const PODCAST_UNLOCK_WINDOW_MS = 60 * 60 * 1000;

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

function buildGenerationRewardRequestId(): string {
  return `generation-reward-${Date.now()}-${Math.round(Math.random() * 1000)}`;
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
  const [rewardMessage, setRewardMessage] = useState<string | null>(null);
  const [rewardLoading, setRewardLoading] = useState(false);
  const [podcastUnlockExpiresAtMs, setPodcastUnlockExpiresAtMs] = useState<number | null>(null);
  const [generationMode, setGenerationMode] = useState<GenerationMode>("narration");
  const [podcastHostVoice, setPodcastHostVoice] = useState<VoiceId>("Puck");
  const [podcastGuestVoice, setPodcastGuestVoice] = useState<VoiceId>("Kore");

  const lastAutoRefreshAtRef = useRef<number | null>(null);
  const pendingNotificationsRef = useRef<Map<string, JobNotificationTracker>>(new Map());
  const latestJobsPollRef = useRef<string | null>(null);
  const hasHydratedJobTrackerRef = useRef(false);
  const lastPaywallProblemRef = useRef<string | null>(null);

  const voicePreference = useUserStore((state) => state.voicePreference);
  const profile = useUserStore((state) => state.profile);
  const setProfile = useUserStore((state) => state.setProfile);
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
  const { saveCurrentEpisode, isSaving, saveError } = useSaveToLibrary();

  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);

  const featuredEpisodes = episodes.slice(0, 5);
  const activeErrorMessage = errorMessage ?? saveError ?? (rewardMessage ? null : problem?.detail ?? null);
  const greetingMessage = resolveGreetingByLocalHour();

  const remainingGenerationChars = profile?.quota.remainingChars ?? 0;
  const nearGenerationLimit = remainingGenerationChars <= GENERATION_REWARD_NEAR_LIMIT_THRESHOLD_CHARS;
  const hasQuotaReachedError = problem?.code === "quota-char-budget-reached";
  const showGenerationRewardCta = Boolean(profile) && (nearGenerationLimit || (hasQuotaReachedError && !rewardMessage));
  const canWatchRewardAd = showGenerationRewardCta && !rewardLoading && !loading;
  const podcastUnlockActive = Boolean(
    podcastUnlockExpiresAtMs !== null && podcastUnlockExpiresAtMs > Date.now()
  );
  const isProUser = profile?.planTier === "pro";
  const podcastLocked = generationMode === "podcast" && !isProUser && !podcastUnlockActive;
  const showLifetimeGenerationQuota =
    isAnonymous ||
    ((profile?.trialGenerationsRemaining ?? 0) >= 3 &&
      (profile?.dailyCount ?? 0) === 0 &&
      (profile?.dailyCharsUsed ?? 0) === 0);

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
      if (nextMode === "podcast" && !isProUser && !podcastUnlockActive) {
        setErrorMessage("Podcast Mode is premium. Watch an ad to unlock one session or upgrade.");
        openPaywall("create.mode-toggle.podcast");
        return;
      }
      setErrorMessage(null);
    },
    [isProUser, openPaywall, podcastUnlockActive]
  );

  const checkLockdownStatus = useCallback(async () => {
    const result = await audioService.getLockdownStatus();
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
          Alert.alert("Generation failed", job.errorMessage ?? "Episode generation failed. Please try again.");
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

  const handleWatchRewardAdForCharacters = useCallback(async () => {
    if (!profile || rewardLoading) {
      return;
    }

    setRewardLoading(true);
    setErrorMessage(null);
    setRewardMessage(null);

    const rewardRequestId = buildGenerationRewardRequestId();
    const rewardPlacement = "home-generation-budget";

    await audioService.trackPlaybackAdEvent({
      requestId: rewardRequestId,
      eventName: "generation_reward_ad_requested",
      rewardRequestId,
      rewardChars: GENERATION_REWARD_FALLBACK_CHARS,
      placement: rewardPlacement,
    });

    try {
      const rewardOutcome = await showRewardedAd();
      if (!rewardOutcome.completed) {
        const failureReason = rewardOutcome.errorReason ?? "Rewarded ad did not complete.";
        await audioService.trackPlaybackAdEvent({
          requestId: rewardRequestId,
          eventName: "generation_reward_ad_failed",
          rewardRequestId,
          rewardChars: GENERATION_REWARD_FALLBACK_CHARS,
          adNetwork: rewardOutcome.adNetwork,
          adUnitId: rewardOutcome.adUnitId,
          placement: rewardPlacement,
          reason: failureReason,
        });
        setErrorMessage(failureReason);
        return;
      }

      const rewardResult = await audioService.claimGenerationReward({
        rewardRequestId,
        rewardChars: GENERATION_REWARD_FALLBACK_CHARS,
        adNetwork: rewardOutcome.adNetwork,
        adUnitId: rewardOutcome.adUnitId,
        placement: rewardPlacement,
      });

      if (rewardResult.error) {
        setErrorMessage(rewardResult.error.detail ?? rewardResult.error.title);
        return;
      }

      const updatedQuota = rewardResult.data.quota;
      if (updatedQuota) {
        setProfile({
          ...profile,
          dailyCharsUsed: updatedQuota.charsUsedToday,
          dailyCharLimit: updatedQuota.baseCharLimit,
          adRewardChars: updatedQuota.adRewardChars,
          lastResetAt: updatedQuota.resetAt,
          quota: {
            charsUsedToday: updatedQuota.charsUsedToday,
            baseCharLimit: updatedQuota.baseCharLimit,
            adRewardChars: updatedQuota.adRewardChars,
            totalBudgetChars: updatedQuota.totalBudgetChars,
            remainingChars: updatedQuota.remainingChars,
            resetAt: updatedQuota.resetAt,
          },
        });
      }

      if (rewardResult.data.rewardApplied) {
        setRewardMessage(`Reward applied: +${GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} characters.`);
      } else {
        setRewardMessage("Reward already applied for this ad view.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to apply ad reward right now.");
    } finally {
      setRewardLoading(false);
    }
  }, [profile, rewardLoading, setProfile]);

  const handleWatchRewardAdForPodcast = useCallback(async () => {
    if (rewardLoading) {
      return;
    }

    setRewardLoading(true);
    setErrorMessage(null);
    setRewardMessage(null);

    const rewardRequestId = buildGenerationRewardRequestId();
    const rewardPlacement = "podcast-mode-unlock";

    await audioService.trackPlaybackAdEvent({
      requestId: rewardRequestId,
      eventName: "generation_reward_ad_requested",
      rewardRequestId,
      placement: rewardPlacement,
      reason: "podcast-mode-unlock",
    });

    try {
      const rewardOutcome = await showRewardedAd();
      if (!rewardOutcome.completed) {
        const failureReason = rewardOutcome.errorReason ?? "Rewarded ad did not complete.";
        await audioService.trackPlaybackAdEvent({
          requestId: rewardRequestId,
          eventName: "generation_reward_ad_failed",
          rewardRequestId,
          adNetwork: rewardOutcome.adNetwork,
          adUnitId: rewardOutcome.adUnitId,
          placement: rewardPlacement,
          reason: failureReason,
        });
        setErrorMessage(failureReason);
        return;
      }

      const rewardResult = await audioService.trackPlaybackAdEvent({
        requestId: rewardRequestId,
        eventName: "generation_reward_ad_completed",
        rewardRequestId,
        adNetwork: rewardOutcome.adNetwork,
        adUnitId: rewardOutcome.adUnitId,
        placement: rewardPlacement,
        reason: "podcast-mode-unlock",
      });

      if (rewardResult.error) {
        setErrorMessage(rewardResult.error.detail ?? rewardResult.error.title);
        return;
      }

      if (rewardResult.data.rewardApplied) {
        const unlockExpiresAt = Date.now() + PODCAST_UNLOCK_WINDOW_MS;
        setPodcastUnlockExpiresAtMs(unlockExpiresAt);
        setRewardMessage("Podcast Mode unlocked for 60 minutes.");
      } else {
        setRewardMessage("Podcast unlock already active.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to unlock Podcast Mode right now.");
    } finally {
      setRewardLoading(false);
    }
  }, [rewardLoading]);

  const handleGeneratePress = useCallback(async () => {
    const trimmedUrl = sanitizeInput(redditUrl);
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

    if (generationMode === "podcast" && podcastLocked) {
      setErrorMessage("Podcast Mode is locked. Watch an ad or upgrade to continue.");
      return;
    }

    setErrorMessage(null);
    setRewardMessage(null);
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
    const success = await generate(requestPayload);
    if (success) {
      setRedditUrl("");
      router.push("/(tabs)/library");
    }
  }, [
    generate,
    generationMode,
    isGenerationLocked,
    lockdownReason,
    podcastGuestVoice,
    podcastHostVoice,
    podcastLocked,
    redditUrl,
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
                    {option.value === "podcast" ? " • Premium" : ""}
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
                Access requires ParseCast Pro, or unlock one Podcast Mode session by watching a rewarded ad.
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
              {podcastLocked ? (
                <View style={styles.podcastUnlockCard}>
                  <Text style={styles.podcastUnlockText}>
                    Podcast Mode is locked. Watch a 1 minute ad to unlock one session, or upgrade to Pro.
                  </Text>
                  <Pressable
                    style={[styles.podcastUnlockButton, rewardLoading ? styles.podcastUnlockButtonDisabled : null]}
                    disabled={rewardLoading}
                    onPress={() => {
                      void handleWatchRewardAdForPodcast();
                    }}
                  >
                    {rewardLoading ? (
                      <ActivityIndicator size="small" color="#000000" />
                    ) : (
                      <Text style={styles.podcastUnlockButtonLabel}>Watch ad to unlock Podcast Mode</Text>
                    )}
                  </Pressable>
                  <Pressable
                    style={styles.podcastUpgradeButton}
                    onPress={() => {
                      openPaywall("home.podcast-lock.go-premium");
                    }}
                  >
                    <Text style={styles.podcastUpgradeButtonLabel}>Go Premium</Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.podcastUnlockedText}>
                  {isProUser
                    ? "Podcast Mode unlocked with Pro."
                    : `Podcast unlock active until ${new Date(podcastUnlockExpiresAtMs ?? Date.now()).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}.`}
                </Text>
              )}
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
                onChangeText={setRedditUrl}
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
              <Text style={styles.metaChip}>
                {showLifetimeGenerationQuota
                  ? "3 lifetime generations"
                  : `Chars ${profile?.quota.remainingChars ?? 0}/${profile?.quota.totalBudgetChars ?? 20000} left`}
              </Text>
            </View>

          {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
          {rewardMessage ? <Text style={styles.rewardSuccessText}>{rewardMessage}</Text> : null}
          {activeErrorMessage ? <Text style={styles.errorText}>{activeErrorMessage}</Text> : null}
          {showGenerationRewardCta ? (
            <View style={styles.rewardCtaContainer}>
              <Text style={styles.rewardCtaText}>
                {hasQuotaReachedError
                  ? `You are out of characters for now. Watch a video ad to unlock +${GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} characters.`
                  : `Only ${remainingGenerationChars.toLocaleString()} characters left. Watch a video ad to add +${GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} more.`}
              </Text>
              <Pressable
                style={[styles.rewardCtaButton, !canWatchRewardAd ? styles.rewardCtaButtonDisabled : null]}
                onPress={() => {
                  void handleWatchRewardAdForCharacters();
                }}
                disabled={!canWatchRewardAd}
              >
                {rewardLoading ? (
                  <ActivityIndicator size="small" color="#000000" />
                ) : (
                  <Text style={styles.rewardCtaButtonLabel}>
                    Watch video for +{GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} chars
                  </Text>
                )}
              </Pressable>
            </View>
          ) : null}
        </View>

        {currentEpisode ? (
          <View style={styles.nowPlayingCard}>
            <View style={styles.nowPlayingTextWrap}>
              <Text style={styles.nowPlayingLabel}>Now Playing</Text>
              <Text style={styles.nowPlayingTitle} numberOfLines={1}>
                {truncateTitle(currentEpisode.title)}
              </Text>
            </View>
            <View style={styles.nowPlayingActions}>
              <Pressable
                style={styles.nowPlayingButton}
                onPress={() => {
                  navigateWithLogging("/player", "home.now-playing.open");
                }}
              >
                <Text style={styles.nowPlayingButtonText}>Open</Text>
              </Pressable>
              <Pressable
                style={[styles.nowPlayingButton, isSaving ? styles.nowPlayingButtonDisabled : null]}
                onPress={() => {
                  if (isAnonymous) {
                    navigateToAccountFlow();
                    return;
                  }
                  void saveCurrentEpisode(currentEpisode.id);
                }}
                disabled={isSaving}
              >
                <Text style={styles.nowPlayingButtonText}>{isAnonymous ? "Sign in" : isSaving ? "Saving…" : "Save"}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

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
    podcastUnlockCard: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
      borderRadius: 10,
      borderWidth: 1,
      marginTop: spacing.sm,
      padding: spacing.sm,
    },
    podcastUnlockText: {
      color: palette.textPrimary,
      fontSize: 12,
      lineHeight: 18,
    },
    podcastUnlockButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      justifyContent: "center",
      marginTop: spacing.sm,
      minHeight: 38,
      paddingHorizontal: spacing.sm,
    },
    podcastUnlockButtonDisabled: {
      opacity: 0.65,
    },
    podcastUnlockButtonLabel: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textAlign: "center",
      textTransform: "uppercase",
    },
    podcastUpgradeButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      justifyContent: "center",
      marginTop: spacing.xs,
      minHeight: 34,
      paddingHorizontal: spacing.sm,
    },
    podcastUpgradeButtonLabel: {
      color: palette.textPrimary,
      fontSize: 11,
      fontWeight: "800",
      textAlign: "center",
      textTransform: "uppercase",
    },
    podcastUnlockedText: {
      color: palette.success,
      fontSize: 12,
      marginTop: spacing.sm,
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
    rewardSuccessText: {
      color: palette.success,
      fontSize: 12,
      marginTop: spacing.xs,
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
    rewardCtaContainer: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
      borderRadius: 12,
      borderWidth: 1,
      marginTop: spacing.sm,
      padding: spacing.sm,
    },
    rewardCtaText: {
      color: palette.textPrimary,
      fontSize: 12,
      lineHeight: 18,
    },
    rewardCtaButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      justifyContent: "center",
      marginTop: spacing.sm,
      minHeight: 38,
      paddingHorizontal: spacing.sm,
    },
    rewardCtaButtonDisabled: {
      opacity: 0.65,
    },
    rewardCtaButtonLabel: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textAlign: "center",
      textTransform: "uppercase",
    },
    nowPlayingCard: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderRadius: 14,
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    nowPlayingTextWrap: {
      flex: 1,
      paddingRight: spacing.sm,
    },
    nowPlayingLabel: {
      color: palette.textMuted,
      fontSize: 11,
      fontWeight: "700",
      marginBottom: spacing.xxs,
      textTransform: "uppercase",
    },
    nowPlayingTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
    },
    nowPlayingActions: {
      flexDirection: "row",
      gap: spacing.xs,
    },
    nowPlayingButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      justifyContent: "center",
      minHeight: 36,
      minWidth: 62,
      paddingHorizontal: spacing.sm,
    },
    nowPlayingButtonDisabled: {
      opacity: 0.6,
    },
    nowPlayingButtonText: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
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
