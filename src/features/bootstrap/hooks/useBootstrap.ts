import { useEffect } from "react";

import { ProfileService } from "@/src/services";
import { useUserStore } from "@/src/store";

const profileService = new ProfileService();
const BOOTSTRAP_TIMEOUT_MS = 15000;

export interface BootstrapState {
  isReady: boolean;
  isLoading: boolean;
  errorMessage: string | null;
}

export function useBootstrap(): BootstrapState {
  const bootstrapStatus = useUserStore((state) => state.bootstrapStatus);
  const bootstrapError = useUserStore((state) => state.bootstrapError);
  const setBootstrapStatus = useUserStore((state) => state.setBootstrapStatus);
  const setUserSession = useUserStore((state) => state.setUserSession);

  useEffect(() => {
    if (bootstrapStatus === "idle") {
      setBootstrapStatus("loading");

      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const bootstrapTimeout = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error("Startup timed out while initializing your profile. Check network and Supabase config."));
        }, BOOTSTRAP_TIMEOUT_MS);
      });

      void Promise.race([profileService.bootstrapSession(), bootstrapTimeout])
        .then((session) => {
          setUserSession({
            userId: session.profile.id,
            isAnonymous: session.isAnonymous,
            profile: session.profile,
          });
          setBootstrapStatus("ready");
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : "Failed to bootstrap app.";
          setBootstrapStatus("error", message);
        })
        .finally(() => {
          if (timeoutId !== null) {
            clearTimeout(timeoutId);
          }
        });
    }
  }, [bootstrapStatus, setBootstrapStatus, setUserSession]);

  return {
    isReady: bootstrapStatus === "ready",
    isLoading: bootstrapStatus === "loading" || bootstrapStatus === "idle",
    errorMessage: bootstrapError,
  };
}
