import React from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { colors } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";
import { useColorScheme } from "@/src/hooks/useColorScheme";

interface SectionHeaderProps {
  title: string;
  onPressMore?: () => void;
}

export function SectionHeader({ title, onPressMore }: SectionHeaderProps) {
  const theme = useColorScheme();
  const palette = colors[theme];

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: palette.textPrimary }]}>
        {title}
      </Text>
      {onPressMore && (
        <Pressable onPress={onPressMore}>
          <Text style={[styles.moreText, { color: palette.textSecondary }]}>
            See all
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  moreText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
