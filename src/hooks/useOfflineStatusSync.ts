import * as Network from "expo-network";
import { useEffect } from "react";
import { AppState } from "react-native";

import { useSystemStore } from "@/src/store/index";

function resolveOfflineStatus(state: Network.NetworkState): boolean {
  if (typeof state.isInternetReachable === "boolean") {
    return !state.isInternetReachable;
  }

  if (typeof state.isConnected === "boolean") {
    return !state.isConnected;
  }

  return true;
}

export function useOfflineStatusSync(): void {
  const setOfflineStatus = useSystemStore((state) => state.setOfflineStatus);

  useEffect(() => {
    let isCancelled = false;

    const syncNetworkState = async (): Promise<void> => {
      try {
        const networkState = await Network.getNetworkStateAsync();
        if (isCancelled) {
          return;
        }
        setOfflineStatus(resolveOfflineStatus(networkState));
      } catch {
        if (!isCancelled) {
          setOfflineStatus(true);
        }
      }
    };

    void syncNetworkState();

    const networkSubscription = Network.addNetworkStateListener((networkState) => {
      setOfflineStatus(resolveOfflineStatus(networkState));
    });
    const appStateSubscription = AppState.addEventListener("change", (nextAppState) => {
      if (nextAppState === "active") {
        void syncNetworkState();
      }
    });

    return () => {
      isCancelled = true;
      networkSubscription.remove();
      appStateSubscription.remove();
    };
  }, [setOfflineStatus]);
}
