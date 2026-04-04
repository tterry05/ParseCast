import { View, Text, StyleSheet, ViewStyle } from "react-native";
import type { ReactNode } from "react";

interface BannerProps {
  message: string;
  type: "info" | "warning" | "error";
}

const bannerStyles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderLeftWidth: 4,
    borderRadius: 12,
    overflow: "hidden",
  },
  text: {
    fontSize: 14,
    lineHeight: 20,
  },
  info: {
    borderLeftColor: "#0066CC",
    backgroundColor: "#EBF0FF",
  },
  warning: {
    borderLeftColor: "#FF9900",
    backgroundColor: "#FFF5E6",
  },
  error: {
    borderLeftColor: "#CC0000",
    backgroundColor: "#FFE6E6",
  },
  infoText: {
    color: "#003DB3",
  },
  warningText: {
    color: "#CC6600",
  },
  errorText: {
    color: "#CC0000",
  },
});

export function Banner({ message, type }: BannerProps): ReactNode {
  const containerStyle: ViewStyle[] = [
    bannerStyles.container,
    bannerStyles[type],
  ];

  const textStyle = [
    bannerStyles.text,
    bannerStyles[`${type}Text`],
  ];

  return (
    <View accessibilityRole="alert" style={containerStyle}>
      <Text style={textStyle}>{message}</Text>
    </View>
  );
}
