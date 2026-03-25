import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Tabs } from "expo-router";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useUserStore } from "@/src/store";
import { colors } from "@/src/theme/colors";

interface TabIconProps {
  color: string;
  size: number;
}

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const userRole = useUserStore((state) => state.profile?.role ?? "user");
  const isAdmin = userRole === "admin" || userRole === "owner";

  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: palette.surface,
        },
        headerTitleStyle: {
          color: palette.textPrimary,
          fontWeight: "700",
        },
        headerTintColor: palette.textPrimary,
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Generate",
          tabBarIcon: ({ color, size }: TabIconProps) => (
            <MaterialCommunityIcons name="link-variant" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: "Library",
          tabBarIcon: ({ color, size }: TabIconProps) => (
            <MaterialCommunityIcons name="playlist-music" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="hot-stories"
        options={{
          title: "Hot Stories",
          tabBarIcon: ({ color, size }: TabIconProps) => (
            <MaterialCommunityIcons name="fire-circle" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size }: TabIconProps) => (
            <MaterialCommunityIcons name="cog-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="admin"
        options={
          isAdmin
            ? {
                title: "Admin",
                tabBarIcon: ({ color, size }: TabIconProps) => (
                  <MaterialCommunityIcons name="shield-account-outline" color={color} size={size} />
                ),
              }
            : {
                title: "Admin",
                tabBarIcon: ({ color, size }: TabIconProps) => (
                  <MaterialCommunityIcons name="shield-account-outline" color={color} size={size} />
                ),
                href: null,
              }
        }
      />
    </Tabs>
  );
}
