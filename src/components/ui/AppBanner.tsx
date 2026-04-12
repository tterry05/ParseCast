import { useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Banner } from "@/src/components/ui/Banner";
import { useUserStore } from "@/src/store";
import { spacing } from "@/src/theme";

interface AppBannerProps {
  topInset?: number;
}

const DISMISS_BUTTON_SIZE = 32;

export function AppBanner({ topInset = 0 }: AppBannerProps): ReactNode {
  const insets = useSafeAreaInsets();
  const bannerMessage = useUserStore((state) => state.safetyToggles.bannerMessage);
  const bannerType = useUserStore((state) => state.safetyToggles.bannerType);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(null);

  const bannerKey = useMemo(() => {
    if (!bannerMessage || !bannerType) {
      return null;
    }

    return `${bannerType}:${bannerMessage}`;
  }, [bannerMessage, bannerType]);

  if (!bannerMessage || !bannerType || bannerKey === dismissedBannerKey) {
    return null;
  }

  const dismissTextColor = getDismissTextColor(bannerType);
  const dismissButtonRight = insets.right + spacing.lg;
  const containerPaddingRight = dismissButtonRight + DISMISS_BUTTON_SIZE;

  return (
    <View pointerEvents="box-none" style={[styles.overlayRoot, { paddingTop: topInset + spacing.sm }]} testID="app-banner-overlay">
      <View style={[styles.container, { paddingRight: containerPaddingRight }]} testID="app-banner-container">
        <Banner message={bannerMessage} type={bannerType} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss admin banner"
          hitSlop={8}
          onPress={() => {
            setDismissedBannerKey(bannerKey);
          }}
          style={[styles.dismissButton, { right: dismissButtonRight }]}
          testID="app-banner-dismiss"
        >
          <Text style={[styles.dismissText, { color: dismissTextColor }]}>×</Text>
        </Pressable>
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
    top: 0,
    width: DISMISS_BUTTON_SIZE,
  },
  dismissText: {
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 22,
  },
});

