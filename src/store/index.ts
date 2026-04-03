import { create } from "zustand";

import { createAudioSlice } from "@/src/store/audioSlice";
import { createUserSlice } from "@/src/store/userSlice";
import { createSystemSlice } from "@/src/store/systemSlice";
import type { AppStore } from "@/src/store/store.types";

export const useAppStore = create<AppStore>()((...args) => ({
  ...createAudioSlice(...args),
  ...createUserSlice(...args),
  ...createSystemSlice(...args),
}));

export const useAudioStore = <TSelected>(selector: (state: AppStore) => TSelected): TSelected =>
  useAppStore(selector);

export const useUserStore = <TSelected>(selector: (state: AppStore) => TSelected): TSelected =>
  useAppStore(selector);

export const useSystemStore = <TSelected>(selector: (state: AppStore) => TSelected): TSelected =>
  useAppStore(selector);

export type { AppStore, AudioSlice, BootstrapStatus, UserSlice, SystemSlice } from "@/src/store/store.types";
