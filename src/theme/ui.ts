import { StyleSheet } from "react-native";

import type { AppPalette } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";

export function createAppUiStyles(palette: AppPalette) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: palette.background,
    },
    contentContainer: {
      padding: spacing.md,
      paddingBottom: spacing.xxl,
    },
    heroCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.md,
    },
    heroTitle: {
      color: palette.textPrimary,
      fontSize: 24,
      fontWeight: "700",
      marginBottom: spacing.xs,
    },
    heroSubtitle: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
    },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.md,
    },
    sectionTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
      marginBottom: spacing.xs,
    },
    bodyText: {
      color: palette.textSecondary,
      fontSize: 14,
      lineHeight: 20,
    },
    input: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 15,
      marginBottom: spacing.sm,
      minHeight: 48,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    primaryButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      minHeight: 48,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
    },
    primaryButtonText: {
      color: "#FFFFFF",
      fontSize: 15,
      fontWeight: "700",
    },
    secondaryButton: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      marginTop: spacing.xs,
      minHeight: 42,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
    },
    secondaryButtonText: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
    },
    placeholderCard: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.md,
    },
    placeholderHeader: {
      alignItems: "center",
      flexDirection: "row",
      marginBottom: spacing.xs,
    },
    placeholderTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
      marginLeft: spacing.xs,
    },
    errorCard: {
      backgroundColor: palette.surface,
      borderColor: palette.danger,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.md,
    },
    errorText: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
    },
  });
}
