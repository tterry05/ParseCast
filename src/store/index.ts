import { create } from "zustand";

import { createAudioSlice } from "@/src/store/audioSlice";
import { createUserSlice } from "@/src/store/userSlice";
import type { AppStore } from "@/src/store/store.types";

export const useAppStore = create<AppStore>()((...args) => ({
  ...createAudioSlice(...args),
  ...createUserSlice(...args),
}));

export const useAudioStore = <TSelected>(selector: (state: AppStore) => TSelected): TSelected =>
  useAppStore(selector);

export const useUserStore = <TSelected>(selector: (state: AppStore) => TSelected): TSelected =>
  useAppStore(selector);

export type { AppStore, AudioSlice, BootstrapStatus, UserSlice } from "@/src/store/store.types";
