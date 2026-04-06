import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import "react-native-reanimated";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { AppBanner } from "@/src/components/ui/AppBanner";
import { BootstrapGate } from "@/src/features/bootstrap/components/BootstrapGate";
import { PlayerProvider } from "@/src/features/player";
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
  const insets = useSafeAreaInsets();

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <BootstrapGate>
          <PlayerProvider>
            <View style={{ flex: 1 }}>
              <AppBanner topInset={insets.top} />
              <View style={{ flex: 1 }}>
                <Stack>
                  <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                  <Stack.Screen
                    name="player"
                    options={{
                      headerShown: false,
                      presentation: "modal",
                      animation: "slide_from_bottom",
                    }}
                  />
                  <Stack.Screen
                    name="(modals)/paywall"
                    options={{
                      headerShown: false,
                      presentation: "fullScreenModal",
                    }}
                  />
                  <Stack.Screen
                    name="(modals)/report-issue"
                    options={{
                      headerShown: false,
                      presentation: "modal",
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
              </View>
            </View>
          </PlayerProvider>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
        </BootstrapGate>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
