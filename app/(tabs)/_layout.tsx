import { Ionicons } from "@expo/vector-icons";
import { BottomTabBar, type BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { router, Tabs } from "expo-router";
import { useCallback, useMemo } from "react";
import { Pressable, View } from "react-native";

import { MiniPlayer } from "@/src/components/ui/MiniPlayer";
import { isAccountTabAvailable } from "@/src/features/auth";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useUserStore } from "@/src/store";
import { colors } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("tabs-layout");

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountRouteAvailable = isAccountTabAvailable(accountTabEnabled);

  const handleReportIssue = useCallback(() => {
    logger.info("nav.report-issue.tap", {
      source: "nav_bar",
    });
    router.push("/(modals)/report-issue?source=nav" as never);
  }, []);

  const tabBar = useMemo(
    () =>
      function TabBarWithMiniPlayer(props: BottomTabBarProps) {
        return (
          <View>
            <MiniPlayer />
            <BottomTabBar {...props} />
          </View>
        );
      },
    []
  );

  return (
    <Tabs
      tabBar={tabBar}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.tabBarBackground,
          borderTopColor: palette.tabBarBorder,
        },
        tabBarLabelStyle: {
          fontWeight: "700",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarLabel: "Home",
          tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          tabBarLabel: "Create",
          tabBarIcon: ({ color, size }) => <Ionicons name="add-circle" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          tabBarLabel: "Library",
          tabBarIcon: ({ color, size }) => <Ionicons name="library" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          tabBarLabel: "Settings",
          tabBarIcon: ({ color, size }) => <Ionicons name="settings" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          href: accountRouteAvailable ? "/(tabs)/account" : null,
          tabBarLabel: "Account",
          tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="report"
        options={{
          tabBarLabel: "Report",
          tabBarIcon: ({ color, size }) => <Ionicons name="alert-circle" size={size} color={color} />,
        }}
        listeners={() => ({
          tabPress: (e) => {
            e.preventDefault();
            handleReportIssue();
          },
        })}
      />
    </Tabs>
  );
}
