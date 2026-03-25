import { Link, Stack } from "expo-router";
import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, spacing, type AppPalette } from "@/src/theme";

export default function NotFoundScreen() {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];
  const styles = useMemo(() => createStyles(palette), [palette]);

  return (
    <>
      <Stack.Screen options={{ title: "Not Found" }} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.body}>
          <Text style={styles.title} selectable>
            This screen got lost in the mix.
          </Text>
          <Text style={styles.subtitle}>Jump back to your feed and keep listening.</Text>

          <Link href="/" style={styles.link}>
            <Text style={styles.linkText}>Return to Home</Text>
          </Link>
        </View>
      </ScrollView>
    </>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    container: {
      backgroundColor: palette.background,
      flex: 1,
    },
    contentContainer: {
      justifyContent: "center",
      minHeight: "100%",
    },
    body: {
      alignItems: "center",
      padding: spacing.xl,
    },
    link: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      marginTop: spacing.lg,
      overflow: "hidden",
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    linkText: {
      color: palette.accent,
      fontSize: 16,
      fontWeight: "700",
    },
    title: {
      color: palette.textPrimary,
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.5,
      textAlign: "center",
    },
    subtitle: {
      color: palette.textSecondary,
      fontSize: 17,
      lineHeight: 24,
      marginTop: spacing.sm,
      textAlign: "center",
    },
  });
