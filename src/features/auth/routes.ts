export type AccountEntryRoute = "/(tabs)/account" | "/(tabs)/settings";

export function isAccountTabAvailable(accountTabEnabled: boolean): boolean {
  return accountTabEnabled || __DEV__;
}

export function resolveAccountEntryRoute(accountTabEnabled: boolean): AccountEntryRoute {
  return isAccountTabAvailable(accountTabEnabled) ? "/(tabs)/account" : "/(tabs)/settings";
}
