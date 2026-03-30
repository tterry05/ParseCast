/**
 * Product rollout flags consumed directly by the mobile UI.
 * Keep this list lean: only flags that gate user-facing behavior on-device.
 */
export const HOME_ROLLOUT_FLAGS = {
  gr02Enabled: "feature.gr_02.enabled",
  gr08Enabled: "feature.gr_08.enabled",
  gr09Enabled: "feature.gr_09.enabled",
  gr12Enabled: "feature.gr_12.enabled",
} as const;

export const HOT_STORIES_ROLLOUT_FLAGS = {
  gr01Enabled: "feature.gr_01.enabled",
  gr10Enabled: "feature.gr_10.enabled",
  gr11Enabled: "feature.gr_11.enabled",
} as const;

/**
 * Operational/admin flags that exist in DB but are not part of the Home rollout state.
 */
export const OPERATIONS_FLAGS = {
  adminTabEnabled: "admin_tab_enabled",
  hotStoriesEnabled: "hot_stories_enabled",
  storyIntakeSearchEnabled: "story_intake_search_enabled",
} as const;

export type HomeRolloutFlagKey = (typeof HOME_ROLLOUT_FLAGS)[keyof typeof HOME_ROLLOUT_FLAGS];
export type HotStoriesRolloutFlagKey = (typeof HOT_STORIES_ROLLOUT_FLAGS)[keyof typeof HOT_STORIES_ROLLOUT_FLAGS];
export type RolloutFlagKey = HomeRolloutFlagKey | HotStoriesRolloutFlagKey;
export type OperationsFlagKey = (typeof OPERATIONS_FLAGS)[keyof typeof OPERATIONS_FLAGS];
export type FeatureFlagKey = RolloutFlagKey | OperationsFlagKey;

export const FEATURE_FLAG_REGISTRY = {
  rollout: {
    home: HOME_ROLLOUT_FLAGS,
    hotStories: HOT_STORIES_ROLLOUT_FLAGS,
  },
  operations: OPERATIONS_FLAGS,
} as const;

export interface HomeRolloutFlagsState {
  gr02Enabled: boolean;
  gr08Enabled: boolean;
  gr09Enabled: boolean;
  gr12Enabled: boolean;
}

export interface HotStoriesRolloutFlagsState {
  gr01Enabled: boolean;
  gr10Enabled: boolean;
  gr11Enabled: boolean;
}

export const DEFAULT_HOME_ROLLOUT_FLAGS: HomeRolloutFlagsState = {
  gr02Enabled: false,
  gr08Enabled: false,
  gr09Enabled: false,
  gr12Enabled: false,
};

export const DEFAULT_HOT_STORIES_ROLLOUT_FLAGS: HotStoriesRolloutFlagsState = {
  gr01Enabled: false,
  gr10Enabled: false,
  gr11Enabled: false,
};

export function toClientFeatureConfigKey(flagKey: RolloutFlagKey): string {
  return `feature:${flagKey}`;
}

export function readHomeRolloutFlags(configMap: ReadonlyMap<string, unknown>): HomeRolloutFlagsState {
  return {
    gr02Enabled: configMap.get(toClientFeatureConfigKey(HOME_ROLLOUT_FLAGS.gr02Enabled)) === true,
    gr08Enabled: configMap.get(toClientFeatureConfigKey(HOME_ROLLOUT_FLAGS.gr08Enabled)) === true,
    gr09Enabled: configMap.get(toClientFeatureConfigKey(HOME_ROLLOUT_FLAGS.gr09Enabled)) === true,
    gr12Enabled: configMap.get(toClientFeatureConfigKey(HOME_ROLLOUT_FLAGS.gr12Enabled)) === true,
  };
}

export function readHotStoriesRolloutFlags(configMap: ReadonlyMap<string, unknown>): HotStoriesRolloutFlagsState {
  return {
    gr01Enabled: configMap.get(toClientFeatureConfigKey(HOT_STORIES_ROLLOUT_FLAGS.gr01Enabled)) === true,
    gr10Enabled: configMap.get(toClientFeatureConfigKey(HOT_STORIES_ROLLOUT_FLAGS.gr10Enabled)) === true,
    gr11Enabled: configMap.get(toClientFeatureConfigKey(HOT_STORIES_ROLLOUT_FLAGS.gr11Enabled)) === true,
  };
}
