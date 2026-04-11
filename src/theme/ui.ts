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
      paddingBottom: spacing.xxxl,
    },
    heroCard: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 12,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
      overflow: "hidden", // For image clipping if added
    },
    heroTitle: {
      color: palette.textPrimary,
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.5,
      marginBottom: spacing.xs,
    },
    heroSubtitle: {
      color: palette.textSecondary,
      fontSize: 16,
      lineHeight: 24,
      marginBottom: spacing.sm,
    },
    card: {
      backgroundColor: palette.surface,
      borderRadius: 8,
      marginBottom: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    sectionTitle: {
      color: palette.textPrimary,
      fontSize: 22,
      fontWeight: "700",
      letterSpacing: -0.4,
      marginTop: spacing.lg,
      marginBottom: spacing.md,
    },
    bodyText: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
    },
    input: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 8,
      color: palette.textPrimary,
      fontSize: 16,
      marginBottom: spacing.md,
      minHeight: 52,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    primaryButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 9999, // Pill shape
      minHeight: 52,
      justifyContent: "center",
      paddingHorizontal: spacing.xl,
      boxShadow: `0px 4px 8px ${palette.accent}33`, // 33 is ~20% opacity
    },
    primaryButtonText: {
      color: "#000000", // Dark text on green button for contrast
      fontSize: 16,
      fontWeight: "700",
      letterSpacing: -0.2,
      textTransform: "uppercase",
    },
    secondaryButton: {
      alignItems: "center",
      backgroundColor: "transparent",
      borderColor: palette.border,
      borderRadius: 9999,
      borderWidth: 1,
      marginTop: spacing.sm,
      minHeight: 48,
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
    },
    secondaryButtonText: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "600",
    },
    placeholderCard: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.border,
      borderRadius: 24,
      borderWidth: 1,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    placeholderHeader: {
      alignItems: "center",
      flexDirection: "row",
      marginBottom: spacing.sm,
    },
    placeholderTitle: {
      color: palette.textPrimary,
      fontSize: 25,
      fontWeight: "800",
      marginLeft: spacing.sm,
    },
    errorCard: {
      backgroundColor: palette.surface,
      borderColor: palette.danger,
      borderRadius: 24,
      borderWidth: 1,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    errorText: {
      color: palette.danger,
      fontSize: 17,
      lineHeight: 25,
    },
    headingContainer: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      marginHorizontal: -spacing.md,
      paddingBottom: spacing.md,
      paddingHorizontal: spacing.md,
    },
    headingTitle: {
      color: palette.textPrimary,
      fontSize: 31,
      fontWeight: "800",
      letterSpacing: -0.4,
    },
    headingSubtitle: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
  });
}
