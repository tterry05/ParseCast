import { Platform, StyleSheet, View } from "react-native";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MiniPlayer } from "@/src/components/ui/MiniPlayer";
import { isAccountTabAvailable } from "@/src/features/auth";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useKeyboardVisible } from "@/src/hooks";
import { useUserStore } from "@/src/store";
import { colors } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("tabs-layout");

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountRouteAvailable = isAccountTabAvailable(accountTabEnabled);
  const supportsBottomAccessory = Platform.OS === "ios" && Number(Platform.Version) >= 26;
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const normalizedBottomInset = Number.isFinite(insets.bottom) ? Math.max(0, insets.bottom) : 0;
  const legacyTabBarHeight = Platform.OS === "ios" ? 49 : 56;
  const miniPlayerOffset = normalizedBottomInset + legacyTabBarHeight;
  return (
    <View style={styles.container}>
      <View style={styles.content}>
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
          blurEffect={colorScheme === "dark" ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
          tintColor={palette.tabBarBorder}
          hidden={keyboardVisible}
        >
          {supportsBottomAccessory ? (
            <NativeTabs.BottomAccessory>
              <MiniPlayer placement="accessory" />
            </NativeTabs.BottomAccessory>
          ) : null}
          <NativeTabs.Trigger name="index">
            <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
            <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>

          <NativeTabs.Trigger name="create">
            <NativeTabs.Trigger.Icon sf="plus.circle.fill" md="add_circle" />
            <NativeTabs.Trigger.Label>Create</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>

          <NativeTabs.Trigger name="library" role="bookmarks">
            <NativeTabs.Trigger.Icon sf="bookmark.fill" md="library_music" />
            <NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>

          <NativeTabs.Trigger name="settings">
            <NativeTabs.Trigger.Icon sf="gear" md="settings" />
            <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>

          <NativeTabs.Trigger name="account" hidden={!accountRouteAvailable}>
            <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" md="account_circle" />
            <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        </NativeTabs>
      </View>
      {supportsBottomAccessory ? null : <MiniPlayer bottomOffset={miniPlayerOffset} />}
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1 }, content: { flex: 1 } });
