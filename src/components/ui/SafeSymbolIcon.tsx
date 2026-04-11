import React, { type ComponentProps } from "react";
import { Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { SymbolView } from "expo-symbols";

type SymbolViewProps = ComponentProps<typeof SymbolView>;
type IoniconName = keyof typeof Ionicons.glyphMap;

const symbolFallbackMap: Record<string, IoniconName> = {
  "arrow.down.circle": "download",
  "backward.end.fill": "play-skip-back",
  "bookmark.fill": "bookmark",
  "checkmark.circle.fill": "checkmark-circle",
  "chevron.down": "chevron-down",
  "forward.end.fill": "play-skip-forward",
  "gobackward.15": "play-back",
  "goforward.15": "play-forward",
  "pause.fill": "pause",
  "play.fill": "play",
};

const appOwnership = Constants.appOwnership ?? "standalone";
const shouldUseSymbols = Platform.OS === "ios" && appOwnership !== "expo";

type SafeSymbolIconProps = {
  name: SymbolViewProps["name"];
  size: number;
  tintColor: string;
  style?: SymbolViewProps["style"];
  testID?: string;
};

export function SafeSymbolIcon({ name, size, tintColor, style, testID }: SafeSymbolIconProps) {
  if (shouldUseSymbols) {
    return <SymbolView name={name} size={size} tintColor={tintColor} style={style} testID={testID} />;
  }

  const fallbackKey = typeof name === "string" ? name : "";
  const fallbackName = symbolFallbackMap[fallbackKey] ?? "help-circle";
  // style can be ViewStyle (from SymbolView) or TextStyle (for Ionicons). Cast to any so TypeScript accepts both.
  return <Ionicons name={fallbackName} size={size} color={tintColor} style={style as any} testID={testID} />;
}
