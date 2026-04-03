import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { BootstrapGate } from "@/src/features/bootstrap/components/BootstrapGate";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { ensureReactNativeVersionCompat } from "@/src/utils/react-native-version-compat";

export { ErrorBoundary } from "expo-router";

export const unstable_settings = {
  initialRouteName: "(tabs)",
};

void SplashScreen.preventAutoHideAsync();
ensureReactNativeVersionCompat();

export default function RootLayout() {
  return <RootLayoutNav />;
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <BootstrapGate>
          <Stack>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="player"
              options={{
                title: "Now Playing",
                presentation: "modal",
              }}
            />
            <Stack.Screen
              name="(modals)/paywall"
              options={{
                title: "Premium",
                presentation: "formSheet",
              }}
            />
            <Stack.Screen
              name="privacy-policy"
              options={{
                title: "Privacy Policy",
                presentation: "modal",
              }}
            />
            <Stack.Screen
              name="terms-and-conditions"
              options={{
                title: "Terms & Conditions",
                presentation: "modal",
              }}
            />
            <Stack.Screen name="+not-found" options={{ title: "Not Found" }} />
          </Stack>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
        </BootstrapGate>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
