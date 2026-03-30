import { NativeTabs } from "expo-router/unstable-native-tabs";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useKeyboardVisible } from "@/src/hooks/useKeyboardVisible";
import { useUserStore } from "@/src/store";
import { colors } from "@/src/theme";

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const userRole = useUserStore((state) => state.profile?.role ?? "user");
  const hotStoriesVisible = useUserStore(
    (state) => state.featureFlags.gr01Enabled && state.featureFlags.gr10Enabled && state.featureFlags.gr11Enabled
  );
  const isAdmin = userRole === "admin" || userRole === "owner";
  const keyboardVisible = useKeyboardVisible();

  return (
    <NativeTabs
      backgroundColor={palette.tabBarBackground}
      iconColor={{
        default: palette.textMuted,
        selected: palette.accent,
      }}
      labelStyle={{
        default: {
          color: palette.textMuted,
          fontWeight: "600",
        },
        selected: {
          color: palette.accent,
          fontWeight: "800",
        },
      }}
      disableTransparentOnScrollEdge
      minimizeBehavior="onScrollDown"
      blurEffect={colorScheme === "dark" ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
      tintColor={palette.tabBarBorder}
      hidden={keyboardVisible}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="library" role="bookmarks">
        <NativeTabs.Trigger.Icon sf="bookmark.fill" md="library_music" />
        <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="hot-stories" role="featured" hidden={!hotStoriesVisible}>
        <NativeTabs.Trigger.Icon sf="flame.fill" md="whatshot" />
        <NativeTabs.Trigger.Label>Hot Stories</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon sf="gear" md="settings" />
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="account" hidden>
        <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" md="account_circle" />
        <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="admin" hidden={!isAdmin}>
        <NativeTabs.Trigger.Icon sf="lock.shield.fill" md="admin_panel_settings" />
        <NativeTabs.Trigger.Label>Admin</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
