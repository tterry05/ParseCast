import { View, Text, StyleSheet, ViewStyle } from "react-native";

import { colors } from "@/src/theme";

interface BannerProps {
  message: string;
  type: "info" | "warning" | "error";
}

const bannerStyles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderLeftWidth: 4,
  },
  text: {
    fontSize: 14,
    lineHeight: 20,
  },
  info: {
    borderLeftColor: colors.blue,
    backgroundColor: "#EBF0FF",
  },
  warning: {
    borderLeftColor: colors.orange,
    backgroundColor: "#FFF5E6",
  },
  error: {
    borderLeftColor: colors.red,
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

export function Banner({ message, type }: BannerProps): JSX.Element {
  const containerStyle: ViewStyle[] = [
    bannerStyles.container,
    bannerStyles[type],
  ];

  const textStyle = [
    bannerStyles.text,
    bannerStyles[`${type}Text`],
  ];

  return (
    <View style={containerStyle}>
      <Text style={textStyle}>{message}</Text>
    </View>
  );
}
