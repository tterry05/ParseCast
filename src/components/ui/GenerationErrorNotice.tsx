import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, spacing } from "@/src/theme";

interface GenerationErrorNoticeProps {
  title: string;
  message: string;
  canRetry: boolean;
  showReportIssue: boolean;
  onRetry?: () => void;
  onReportIssue?: () => void;
  retryBusy?: boolean;
}

export function GenerationErrorNotice({
  title,
  message,
  canRetry,
  showReportIssue,
  onRetry,
  onReportIssue,
  retryBusy = false,
}: GenerationErrorNoticeProps): ReactNode {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];
  const styles = createStyles(palette);

  return (
    <View accessibilityRole="alert" style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      <View style={styles.actionRow}>
        {canRetry ? (
          <Pressable
            accessibilityRole="button"
            disabled={retryBusy}
            onPress={onRetry}
            style={[styles.retryButton, retryBusy ? styles.retryButtonDisabled : null]}
          >
            <Text style={styles.retryLabel}>{retryBusy ? "Retrying..." : "Retry once"}</Text>
          </Pressable>
        ) : null}
        {showReportIssue ? (
          <Pressable accessibilityRole="button" onPress={onReportIssue} style={styles.reportButton}>
            <Text style={styles.reportLabel}>Report Issue</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (palette: (typeof colors)["light"]) =>
  StyleSheet.create({
    container: {
      backgroundColor: palette.surface,
      borderColor: palette.danger,
      borderRadius: 12,
      borderWidth: 1,
      marginTop: spacing.sm,
      padding: spacing.sm,
    },
    title: {
      color: palette.danger,
      fontSize: 14,
      fontWeight: "800",
    },
    message: {
      color: palette.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      marginTop: spacing.xxs,
    },
    actionRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    retryButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 999,
      justifyContent: "center",
      minHeight: 32,
      paddingHorizontal: spacing.md,
    },
    retryButtonDisabled: {
      opacity: 0.6,
    },
    retryLabel: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    reportButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 32,
      paddingHorizontal: spacing.md,
    },
    reportLabel: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
  });
