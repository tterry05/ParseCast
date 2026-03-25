import { type PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, spacing } from "@/src/theme";

interface ScreenStateProps extends PropsWithChildren {
  title: string;
  subtitle?: string;
}

export function ScreenState({ children, title, subtitle }: ScreenStateProps) {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <Text style={[styles.title, { color: palette.textPrimary }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: palette.textMuted }]}>{subtitle}</Text> : null}
      <View style={[styles.body, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    borderRadius: 16,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
    width: "100%",
  },
  container: {
    flex: 1,
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
  },
});
