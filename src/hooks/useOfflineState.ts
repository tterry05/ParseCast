import { useSystemStore } from "@/src/store/index";

export function useOfflineState(): boolean {
  return useSystemStore((state) => state.isOffline);
}
