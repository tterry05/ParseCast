import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { Banner } from "@/src/components/ui/Banner";
import { useUserStore } from "@/src/store";
import { spacing } from "@/src/theme";

interface AppBannerProps {
  topInset?: number;
}

export function AppBanner({ topInset = 0 }: AppBannerProps): ReactNode {
  const bannerMessage = useUserStore((state) => state.safetyToggles.bannerMessage);
  const bannerType = useUserStore((state) => state.safetyToggles.bannerType);

  if (!bannerMessage || !bannerType) {
    return null;
  }

  return (
    <View style={[styles.container, { paddingTop: topInset + spacing.sm }]}>
      <Banner message={bannerMessage} type={bannerType} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.md,
  },
});
