import { useEffect } from "react";

import { ProfileService } from "@/src/services";
import { useUserStore } from "@/src/store";

const profileService = new ProfileService();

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
    let active = true;

    const bootstrap = async () => {
      setBootstrapStatus("loading");

      try {
        const profile = await profileService.bootstrapAnonymousProfile();

        if (!active) {
          return;
        }

        setUserSession({
          userId: profile.id,
          isAnonymous: true,
          profile,
        });
        setBootstrapStatus("ready");
      } catch (error) {
        if (!active) {
          return;
        }

        const message = error instanceof Error ? error.message : "Failed to bootstrap app.";
        setBootstrapStatus("error", message);
      }
    };

    if (bootstrapStatus === "idle") {
      void bootstrap();
    }

    return () => {
      active = false;
    };
  }, [bootstrapStatus, setBootstrapStatus, setUserSession]);

  return {
    isReady: bootstrapStatus === "ready",
    isLoading: bootstrapStatus === "loading" || bootstrapStatus === "idle",
    errorMessage: bootstrapError,
  };
}
