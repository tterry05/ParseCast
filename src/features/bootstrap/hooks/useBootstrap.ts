import { useCallback, useEffect } from "react";

import { readClientConfigToggles, readClientConfigVoiceDefaults } from "@/src/config";
import { audioService, ProfileService } from "@/src/services";
import { useSystemStore, useUserStore } from "@/src/store";
import { createClientLogger } from "@/src/utils/client-logger";

const profileService = new ProfileService();
const logger = createClientLogger("bootstrap");
const BOOTSTRAP_TIMEOUT_MS = 15000;
const BOOTSTRAP_TIMEOUT_REASON = "startup-timeout";

function toBootstrapUserMessage(message: string): string {
  const normalized = message.trim().toLowerCase();
  if (
    normalized.includes(BOOTSTRAP_TIMEOUT_REASON) ||
    normalized.includes("timed out") ||
    normalized.includes("timeout")
  ) {
    return "ParseCast is taking longer than expected to start. Please try again in a moment.";
  }
  if (
    normalized.includes("network") ||
    normalized.includes("fetch") ||
    normalized.includes("connection") ||
    normalized.includes("offline")
  ) {
    return "We couldn't connect right now. Check your internet connection and try again.";
  }
  if (normalized.includes("session")) {
    return "We couldn't restore your session. Please try again.";
  }
  if (
    normalized.includes("missing-supabase-public-config") ||
    normalized.includes("set expo_public_supabase_url") ||
    normalized.includes("set expo_public_supabase_anon_key")
  ) {
    return "ParseCast setup looks incomplete right now. Please try again in a moment.";
  }
  return "We couldn't finish starting ParseCast. Please close and reopen the app, then try again.";
}

function toBootstrapGuidance(message: string): string {
  const normalized = message.trim().toLowerCase();
  if (
    normalized.includes(BOOTSTRAP_TIMEOUT_REASON) ||
    normalized.includes("timed out") ||
    normalized.includes("timeout")
  ) {
    return "Startup timeout: profile initialization exceeded the configured timeout.";
  }
  if (
    normalized.includes("network") ||
    normalized.includes("fetch") ||
    normalized.includes("connection") ||
    normalized.includes("offline")
  ) {
    return "Startup network failure while contacting ParseCast services.";
  }
  if (
    normalized.includes("missing-supabase-public-config") ||
    normalized.includes("set expo_public_supabase_url") ||
    normalized.includes("set expo_public_supabase_anon_key")
  ) {
    return "Startup missing public Supabase configuration.";
  }
  if (normalized.includes("session")) {
    return "Startup session recovery failure.";
  }
  return "Startup unexpected failure. See bootstrap logs for details.";
}

function shouldUseAnonymousRateLimitFallback(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return normalized.includes("anonymous mode") || normalized.includes("rate limit");
}

export interface BootstrapState {
  isReady: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  bootstrap: () => void;
}

export function useBootstrap(): BootstrapState {
  const bootstrapStatus = useUserStore((state) => state.bootstrapStatus);
  const bootstrapError = useUserStore((state) => state.bootstrapError);
  const setBootstrapStatus = useUserStore((state) => state.setBootstrapStatus);
  const clearUserSession = useUserStore((state) => state.clearUserSession);
  const setUserSession = useUserStore((state) => state.setUserSession);
  const setAuthGuidance = useUserStore((state) => state.setAuthGuidance);
  const recordSessionRefreshOutcome = useUserStore((state) => state.recordSessionRefreshOutcome);
  const setLastSignOutReason = useUserStore((state) => state.setLastSignOutReason);
  const setSafetyToggles = useUserStore((state) => state.setSafetyToggles);
  const setVoicePreference = useUserStore((state) => state.setVoicePreference);
  const setConfiguredDefaultVoice = useSystemStore((state) => state.setConfiguredDefaultVoice);

  const bootstrap = useCallback(() => {
    if (bootstrapStatus === "loading") {
      logger.debug("bootstrap.start.skipped", {
        reason: "status-loading",
        bootstrapStatus,
      });
      return;
    }

    const startedAt = Date.now();
    logger.info("bootstrap.start", {
      timeoutMs: BOOTSTRAP_TIMEOUT_MS,
      fromStatus: bootstrapStatus,
      toStatus: "loading",
    });

    setBootstrapStatus("loading");
    setAuthGuidance(null);
    setLastSignOutReason(null);

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const bootstrapTimeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        logger.warn("bootstrap.timeout", {
          elapsedMs: Date.now() - startedAt,
          timeoutMs: BOOTSTRAP_TIMEOUT_MS,
        });
        reject(new Error("startup-timeout"));
      }, BOOTSTRAP_TIMEOUT_MS);
    });

    void Promise.race([profileService.bootstrapSession(), bootstrapTimeout])
      .then(async (session) => {
        logger.info("bootstrap.session.success", {
          elapsedMs: Date.now() - startedAt,
          isAnonymous: session.isAnonymous,
          repairAttempts: session.sessionRepair.attempts,
          repairSuccess: session.sessionRepair.success,
          forcedReauthRequired: session.sessionRepair.forcedReauthRequired,
        });
        if (session.sessionRepair.attempts > 0 || !session.sessionRepair.success) {
          recordSessionRefreshOutcome({
            attempts: session.sessionRepair.attempts,
            success: session.sessionRepair.success,
          });
        }
        setAuthGuidance(session.sessionRepair.guidanceMessage);
        if (session.sessionRepair.forcedReauthRequired) {
          setLastSignOutReason("forced_reauth");
        } else if (!session.sessionRepair.success && session.sessionRepair.failureReason) {
          setLastSignOutReason("session_missing");
        }
        setUserSession({
          userId: session.profile.id,
          isAnonymous: session.isAnonymous,
          profile: session.profile,
        });

        logger.info("bootstrap.config.fetch.start");
        const configResult = await audioService.getClientConfig();
        if (!configResult.error) {
          logger.info("bootstrap.config.fetch.success", {
            configCount: configResult.data.config.length,
          });
          const configMap = new Map<string, unknown>();
          for (const entry of configResult.data.config) {
            configMap.set(entry.key, entry.value);
          }
          const toggles = readClientConfigToggles(configMap);
          const voiceDefaults = readClientConfigVoiceDefaults(configMap);

          setSafetyToggles({
            hotStoriesEnabled: toggles.hotStoriesEnabled,
            accountTabEnabled: toggles.accountTabEnabled,
            sessionDiagnosticsEnabled: toggles.sessionDiagnosticsEnabled,
            bannerMessage: toggles.bannerMessage,
            bannerType: toggles.bannerType,
            readOnlyModeEnabled: toggles.readOnlyModeEnabled,
            adsEnabled: toggles.adsEnabled,
          });
          setConfiguredDefaultVoice(voiceDefaults.defaultVoiceId, voiceDefaults.configuredDefaultVoiceIdRaw);
          setVoicePreference(voiceDefaults.defaultVoiceId);

          if (voiceDefaults.usedFallback) {
            logger.warn("bootstrap.config.voice-default.fallback", {
              configuredDefaultVoiceIdRaw: voiceDefaults.configuredDefaultVoiceIdRaw,
              appliedDefaultVoiceId: voiceDefaults.defaultVoiceId,
            });
          } else {
            logger.info("bootstrap.config.voice-default.applied", {
              configuredDefaultVoiceIdRaw: voiceDefaults.configuredDefaultVoiceIdRaw,
              appliedDefaultVoiceId: voiceDefaults.defaultVoiceId,
            });
          }
        } else {
          logger.warn("bootstrap.config.fetch.failed", {
            detail: configResult.error.detail,
            title: configResult.error.title,
            status: configResult.error.status,
          });
        }

        logger.info("bootstrap.ready", {
          elapsedMs: Date.now() - startedAt,
          fromStatus: "loading",
          toStatus: "ready",
        });
        setBootstrapStatus("ready");
      })
      .catch((error: unknown) => {
        const technicalMessage =
          error instanceof Error && error.message.trim().length > 0
            ? error.message.trim()
            : "bootstrap-unknown-error";
        if (shouldUseAnonymousRateLimitFallback(technicalMessage)) {
          logger.info("bootstrap.anonymous-rate-limit.fallback", {
            elapsedMs: Date.now() - startedAt,
            fromStatus: "loading",
            toStatus: "ready",
            technicalMessage,
          });
          clearUserSession();
          setLastSignOutReason("session_missing");
          setAuthGuidance("Anonymous startup is temporarily unavailable. Sign in to continue syncing your account.");
          setBootstrapStatus("ready");
          return;
        }
        logger.error("bootstrap.failed", error, {
          elapsedMs: Date.now() - startedAt,
          fromStatus: "loading",
          toStatus: "error",
          technicalMessage,
        });
        const message = toBootstrapUserMessage(technicalMessage);
        setLastSignOutReason("unknown");
        setAuthGuidance(toBootstrapGuidance(technicalMessage));
        setBootstrapStatus("error", message);
      })
      .finally(() => {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
      });
  }, [
    bootstrapStatus,
    recordSessionRefreshOutcome,
    setAuthGuidance,
    clearUserSession,
    setBootstrapStatus,
    setConfiguredDefaultVoice,
    setSafetyToggles,
    setLastSignOutReason,
    setUserSession,
    setVoicePreference,
  ]);

  useEffect(() => {
    if (bootstrapStatus === "idle") {
      logger.info("bootstrap.auto-start");
      bootstrap();
    }
  }, [bootstrapStatus, bootstrap]);

  return {
    isReady: bootstrapStatus === "ready",
    isLoading: bootstrapStatus === "loading" || bootstrapStatus === "idle",
    errorMessage: bootstrapError,
    bootstrap,
  };
}
