import { useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Banner } from "@/src/components/ui/Banner";
import { useSystemStore, useUserStore } from "@/src/store";
import { spacing } from "@/src/theme";

interface AppBannerProps {
  topInset?: number;
}

const DISMISS_BUTTON_SIZE = 32;

export function AppBanner({ topInset = 0 }: AppBannerProps): ReactNode {
  const insets = useSafeAreaInsets();
  const bannerMessage = useUserStore((state) => state.safetyToggles.bannerMessage);
  const bannerType = useUserStore((state) => state.safetyToggles.bannerType);
  const isOffline = useSystemStore((state) => state.isOffline);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(null);

  const resolvedBanner = useMemo(() => {
    if (isOffline) {
      return {
        message: "You're offline. ParseCast is in downloaded-only mode.",
        type: "warning" as const,
        dismissible: false,
      };
    }

    if (!bannerMessage || !bannerType) {
      return null;
    }

    return {
      message: bannerMessage,
      type: bannerType,
      dismissible: true,
    };
  }, [bannerMessage, bannerType, isOffline]);

  const bannerKey = useMemo(() => {
    if (!resolvedBanner) {
      return null;
    }

    return `${resolvedBanner.type}:${resolvedBanner.message}`;
  }, [resolvedBanner]);

  if (!resolvedBanner) {
    return null;
  }

  if (resolvedBanner.dismissible && bannerKey === dismissedBannerKey) {
    return null;
  }

  const dismissTextColor = getDismissTextColor(resolvedBanner.type);
  const dismissButtonRight = insets.right + spacing.lg;
  const containerPaddingRight = dismissButtonRight + DISMISS_BUTTON_SIZE;
  const containerPadding = resolvedBanner.dismissible ? { paddingRight: containerPaddingRight } : null;
  // Compute vertical positioning for the dismiss button:
  // - If a top inset exists, place the button at that inset (top: insets.top).
  // - Else if any right inset exists, pin top and bottom to 0 for vertical centering within container.
  // - Otherwise, let the stylesheet default (top: 12 and bottom: 0) apply.
  const dismissButtonVerticalStyle = insets.top ? { top: insets.top } : insets.right ? { top: 0, bottom: 0 } : null;

  return (
    <View pointerEvents="box-none" style={[styles.overlayRoot, { paddingTop: topInset + spacing.sm }]} testID="app-banner-overlay">
      <View style={[styles.container, containerPadding]} testID="app-banner-container">
        <Banner message={resolvedBanner.message} type={resolvedBanner.type} />
        {resolvedBanner.dismissible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss admin banner"
            hitSlop={8}
            onPress={() => {
              setDismissedBannerKey(bannerKey);
            }}
            style={[styles.dismissButton, { right: dismissButtonRight }, dismissButtonVerticalStyle]}
            testID="app-banner-dismiss"
          >
            <Text style={[styles.dismissText, { color: dismissTextColor }]}>×</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function getDismissTextColor(type: "info" | "warning" | "error"): string {
  switch (type) {
    case "warning":
      return "#CC6600";
    case "error":
      return "#CC0000";
    case "info":
    default:
      return "#003DB3";
  }
}

const styles = StyleSheet.create({
  overlayRoot: {
    elevation: 60,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
    zIndex: 60,
  },
  container: {
    paddingHorizontal: spacing.md,
    position: "relative",
  },
  dismissButton: {
    alignItems: "center",
    bottom: 0,
    height: DISMISS_BUTTON_SIZE,
    justifyContent: "center",
    position: "absolute",
    top: 12,
    width: 32,
  },
  dismissText: {
    fontSize: 28,
    fontWeight: "700",
  },
});

