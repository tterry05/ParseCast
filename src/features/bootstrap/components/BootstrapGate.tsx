import type { PropsWithChildren } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { useBootstrap } from "@/src/features/bootstrap/hooks/useBootstrap";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, spacing } from "@/src/theme";

interface BootstrapGateProps extends PropsWithChildren {
}

export function BootstrapGate({ children }: BootstrapGateProps) {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];
  const { isLoading, errorMessage } = useBootstrap();

  return (
    <View style={styles.container}>
      {children}
      {isLoading ? (
        <View style={[styles.overlay, { backgroundColor: palette.background }]} testID="bootstrap-loading">
          <View style={[styles.loadingCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={[styles.loadingTitle, { color: palette.textPrimary }]}>Warming up PostCast</Text>
            <Text style={[styles.message, { color: palette.textSecondary }]}>
              Syncing profile, quota, and personalized defaults.
            </Text>
          </View>
        </View>
      ) : null}
      {!isLoading && errorMessage ? (
        <View style={[styles.overlay, { backgroundColor: palette.background }]} testID="bootstrap-error">
          <View style={[styles.errorCard, { backgroundColor: palette.surface, borderColor: palette.danger }]}>
            <Text style={[styles.errorTitle, { color: palette.danger }]}>Unable to initialize app</Text>
            <Text style={[styles.message, { color: palette.textSecondary }]}>{errorMessage}</Text>
            <Text style={[styles.guidanceText, { color: palette.textSecondary }]}>
              Check your Supabase env vars and relaunch the app.
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  loadingCard: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    width: "100%",
  },
  loadingTitle: {
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  errorCard: {
    borderRadius: 20,
    borderWidth: 1,
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    width: "100%",
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  message: {
    fontSize: 17,
    lineHeight: 24,
    textAlign: "center",
  },
  guidanceText: {
    fontSize: 14,
    textAlign: "center",
    textTransform: "uppercase",
  },
});
