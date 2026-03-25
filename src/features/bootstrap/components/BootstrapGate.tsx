import { useEffect, useRef, type PropsWithChildren } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { useBootstrap } from "@/src/features/bootstrap/hooks/useBootstrap";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, spacing } from "@/src/theme";

interface BootstrapGateProps extends PropsWithChildren {
  onReady: () => void | Promise<void>;
}

export function BootstrapGate({ children, onReady }: BootstrapGateProps) {
  const hasTriggeredReadyRef = useRef(false);
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];
  const { isLoading, isReady, errorMessage } = useBootstrap();

  useEffect(() => {
    if (!isReady || hasTriggeredReadyRef.current) {
      return;
    }

    hasTriggeredReadyRef.current = true;
    void Promise.resolve(onReady());
  }, [isReady, onReady]);

  if (isLoading) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]} testID="bootstrap-loading">
        <ActivityIndicator size="large" color={palette.accent} />
        <Text style={[styles.message, { color: palette.textSecondary }]}>Starting ThreadCast...</Text>
      </View>
    );
  }

  if (errorMessage) {
    return (
      <View style={[styles.centered, { backgroundColor: palette.background }]} testID="bootstrap-error">
        <Text style={[styles.errorTitle, { color: palette.danger }]}>Unable to initialize app</Text>
        <Text style={[styles.message, { color: palette.textSecondary }]}>{errorMessage}</Text>
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    flex: 1,
    gap: spacing.sm,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    textAlign: "center",
  },
});
