import { Stack, router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, createAppUiStyles, spacing } from "@/src/theme";

type Page = "mobile" | "web";

const PAGES: Page[] = ["mobile", "web"];
const MOBILE_HELP_IMAGE = require("@/assets/images/android-icon-foreground.png");
const WEB_HELP_IMAGE = require("@/assets/images/icon.png");

export default function RedditLinkHelpModalScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const currentPage = PAGES[currentPageIndex] ?? "mobile";

  const handleDismiss = useCallback(() => {
    router.back();
  }, []);

  const canGoLeft = currentPageIndex > 0;
  const canGoRight = currentPageIndex < PAGES.length - 1;

  const handlePressLeft = useCallback(() => {
    if (canGoLeft) {
      setCurrentPageIndex((index) => index - 1);
    }
  }, [canGoLeft]);

  const handlePressRight = useCallback(() => {
    if (canGoRight) {
      setCurrentPageIndex((index) => index + 1);
    }
  }, [canGoRight]);

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Stack.Screen
        options={{
          headerShown: false,
          presentation: "modal",
        }}
      />

      <View style={styles.header}>
        <Pressable
          style={styles.headerBackButton}
          onPress={handleDismiss}
          accessibilityRole="button"
          accessibilityLabel="Close help"
        >
          <Text style={styles.headerBackButtonText}>← Back</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Getting Your Reddit Link</Text>
      </View>

      <View style={styles.contentContainer}>
        <PageContent page={currentPage} palette={palette} ui={ui} styles={styles} />
      </View>

      <View style={styles.footer}>
        <Pressable
          style={[styles.navButton, !canGoLeft && styles.navButtonDisabled]}
          onPress={handlePressLeft}
          disabled={!canGoLeft}
          accessibilityRole="button"
          accessibilityLabel={canGoLeft ? "Previous page" : "No previous page"}
        >
          <Text style={[styles.navButtonText, !canGoLeft && styles.navButtonDisabledText]}>←</Text>
        </Pressable>

        <View style={styles.pageIndicator}>
          {PAGES.map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                index === currentPageIndex ? styles.dotActive : styles.dotInactive,
                { backgroundColor: index === currentPageIndex ? palette.accent : palette.border },
              ]}
            />
          ))}
        </View>

        <Pressable
          style={[styles.navButton, !canGoRight && styles.navButtonDisabled]}
          onPress={handlePressRight}
          disabled={!canGoRight}
          accessibilityRole="button"
          accessibilityLabel={canGoRight ? "Next page" : "No next page"}
        >
          <Text style={[styles.navButtonText, !canGoRight && styles.navButtonDisabledText]}>→</Text>
        </Pressable>
      </View>
    </View>
  );
}

function PageContent({
  page,
  palette,
  ui,
  styles,
}: {
  page: Page;
  palette: typeof colors.light;
  ui: ReturnType<typeof createAppUiStyles>;
  styles: ReturnType<typeof createStyles>;
}) {
  const imageSource = page === "mobile" ? MOBILE_HELP_IMAGE : WEB_HELP_IMAGE;
  const imageLabel = page === "mobile" ? "Reddit mobile sharing screenshot" : "Reddit web sharing screenshot";

  return (
    <View style={styles.pageContent}>
      <Text style={[ui.sectionTitle, styles.pageTitle]}>
        {page === "mobile" ? "Reddit Mobile App" : "Reddit Web Browser"}
      </Text>

      <View style={[styles.screenshotCard, { borderColor: palette.border, backgroundColor: palette.surface }]}>
        <Image source={imageSource} resizeMode="contain" style={styles.screenshotImage} accessibilityLabel={imageLabel} />
        <Text style={[ui.bodyText, styles.screenshotCaption]}>
          {page === "mobile"
            ? "Open a Reddit post, tap share, then copy the link."
            : "Open a Reddit post in your browser, then copy the address-bar URL."}
        </Text>
      </View>

      <View style={styles.stepsContainer}>
        <View style={styles.step}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>1</Text>
          </View>
          <Text style={[ui.bodyText, styles.stepText]}>
            {page === "mobile"
              ? "Open the Reddit app and find the post you want to convert."
              : "Open the Reddit post in your web browser."}
          </Text>
        </View>
        <View style={styles.step}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>2</Text>
          </View>
          <Text style={[ui.bodyText, styles.stepText]}>
            {page === "mobile"
              ? 'Tap the share icon and choose "Copy link."'
              : "Copy the URL from your browser address bar."}
          </Text>
        </View>
        <View style={styles.step}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>3</Text>
          </View>
          <Text style={[ui.bodyText, styles.stepText]}>Paste that URL into the Reddit Link field on the Create screen.</Text>
        </View>
      </View>

      <View style={[styles.exampleBox, { backgroundColor: palette.border }]}>
        <Text style={[ui.bodyText, { fontSize: 12, color: palette.textMuted }]}>
          Example: https://reddit.com/r/AskReddit/comments/abc123/
        </Text>
      </View>
    </View>
  );
}

function createStyles(palette: typeof colors.light) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.background,
    },
    header: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      gap: spacing.xs,
    },
    headerBackButton: {
      alignSelf: "flex-start",
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.xs,
    },
    headerBackButtonText: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "600",
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: "700",
      color: palette.textPrimary,
    },
    contentContainer: {
      flex: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    pageContent: {
      flex: 1,
    },
    pageTitle: {
      marginBottom: spacing.md,
      textAlign: "center",
    },
    screenshotCard: {
      borderWidth: 1,
      borderRadius: 12,
      padding: spacing.md,
      marginBottom: spacing.md,
      alignItems: "center",
      gap: spacing.sm,
    },
    screenshotImage: {
      width: "100%",
      height: 160,
    },
    screenshotCaption: {
      textAlign: "center",
      fontSize: 13,
    },
    stepsContainer: {
      marginBottom: spacing.md,
      gap: spacing.sm,
    },
    step: {
      flexDirection: "row",
      alignItems: "flex-start",
    },
    stepNumber: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: palette.accent,
      justifyContent: "center",
      alignItems: "center",
      marginRight: spacing.sm,
      marginTop: 2,
    },
    stepNumberText: {
      fontSize: 13,
      fontWeight: "700",
      color: "#000",
    },
    stepText: {
      flex: 1,
      fontSize: 14,
    },
    exampleBox: {
      padding: spacing.md,
      borderRadius: 8,
      marginTop: "auto",
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      borderTopWidth: 1,
      borderTopColor: palette.border,
      gap: spacing.md,
    },
    navButton: {
      width: 44,
      height: 36,
      borderRadius: 8,
      backgroundColor: palette.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    navButtonDisabled: {
      backgroundColor: palette.border,
      opacity: 0.5,
    },
    navButtonText: {
      fontSize: 18,
      fontWeight: "700",
      color: "#000",
      lineHeight: 22,
    },
    navButtonDisabledText: {
      color: palette.textMuted,
    },
    pageIndicator: {
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "center",
      flex: 1,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    dotActive: {
      width: 24,
      borderRadius: 4,
    },
    dotInactive: {},
  });
}
