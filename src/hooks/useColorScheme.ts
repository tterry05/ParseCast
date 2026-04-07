import { useColorScheme as useNativeColorScheme } from "react-native";
import { useSystemStore } from "@/src/store";

export type AppColorScheme = "light" | "dark";

export function useColorScheme(): AppColorScheme {
  const nativeColorScheme = useNativeColorScheme();
  const themePreference = useSystemStore((state) => state.themePreference);

  if (themePreference === "system") {
    return nativeColorScheme === "dark" ? "dark" : "light";
  }

  return themePreference;
}
