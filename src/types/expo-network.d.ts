declare module "expo-network" {
  // Minimal ambient declaration to satisfy TypeScript in environments where expo-network types are not installed.
  export interface NetworkState {
    isConnected?: boolean;
    isInternetReachable?: boolean;
    [key: string]: any;
  }

  export function getNetworkStateAsync(): Promise<NetworkState>;
  export function addNetworkStateListener(
    listener: (state: NetworkState) => void
  ): { remove: () => void };
}
