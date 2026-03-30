import { useCallback, useEffect } from "react";

import { HOT_STORIES_ROLLOUT_FLAGS, toClientFeatureConfigKey } from "@/src/config";
import { AudioService, CaptchaService, ProfileService } from "@/src/services";
import { useUserStore } from "@/src/store";

const profileService = new ProfileService();
const audioService = new AudioService();
const captchaService = new CaptchaService();
const BOOTSTRAP_TIMEOUT_MS = 15000;

export interface BootstrapState {
  isReady: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  captchaEnabled: boolean;
  bootstrapWithCaptcha: (captchaToken: string | null) => void;
}

export function useBootstrap(): BootstrapState {
  const bootstrapStatus = useUserStore((state) => state.bootstrapStatus);
  const bootstrapError = useUserStore((state) => state.bootstrapError);
  const setBootstrapStatus = useUserStore((state) => state.setBootstrapStatus);
  const setUserSession = useUserStore((state) => state.setUserSession);
  const setAuthGuidance = useUserStore((state) => state.setAuthGuidance);
  const recordSessionRefreshOutcome = useUserStore((state) => state.recordSessionRefreshOutcome);
  const setLastSignOutReason = useUserStore((state) => state.setLastSignOutReason);
  const setFeatureFlags = useUserStore((state) => state.setFeatureFlags);
  const captchaEnabled = captchaService.isEnabled();

  const bootstrapWithCaptcha = useCallback((captchaToken: string | null) => {
    if (bootstrapStatus !== "idle") {
      return;
    }

    setBootstrapStatus("loading");
    setAuthGuidance(null);
    setLastSignOutReason(null);

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const bootstrapTimeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Startup timed out while initializing your profile. Check network and Supabase config."));
      }, BOOTSTRAP_TIMEOUT_MS);
    });

    void Promise.race([profileService.bootstrapSession(captchaToken ?? undefined), bootstrapTimeout])
      .then(async (session) => {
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

        const configResult = await audioService.getClientConfig();
        if (!configResult.error) {
          const configMap = new Map<string, unknown>();
          for (const entry of configResult.data.config) {
            configMap.set(entry.key, entry.value);
          }

          setFeatureFlags({
            gr01Enabled:
              configMap.get(toClientFeatureConfigKey(HOT_STORIES_ROLLOUT_FLAGS.gr01Enabled)) === true,
            gr10Enabled:
              configMap.get(toClientFeatureConfigKey(HOT_STORIES_ROLLOUT_FLAGS.gr10Enabled)) === true,
            gr11Enabled:
              configMap.get(toClientFeatureConfigKey(HOT_STORIES_ROLLOUT_FLAGS.gr11Enabled)) === true,
          });
        }

        setBootstrapStatus("ready");
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Failed to bootstrap app.";
        setLastSignOutReason("unknown");
        setAuthGuidance("Session bootstrap failed. Retry after checking your connection and Supabase auth settings.");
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
    setBootstrapStatus,
    setFeatureFlags,
    setLastSignOutReason,
    setUserSession,
  ]);

  useEffect(() => {
    if (bootstrapStatus === "idle" && !captchaEnabled) {
      bootstrapWithCaptcha(null);
    }
  }, [bootstrapStatus, bootstrapWithCaptcha, captchaEnabled]);

  return {
    isReady: bootstrapStatus === "ready",
    isLoading: bootstrapStatus === "loading" || bootstrapStatus === "idle",
    errorMessage: bootstrapError,
    captchaEnabled,
    bootstrapWithCaptcha,
  };
}
