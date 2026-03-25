import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { getSupportedVoices } from "@/src/services";
import {
  getAdPlacementConfig,
  getRevenueCatApiKey,
  hasAdMobAppId,
  hasRevenueCatKey,
  RevenueCatService,
} from "@/src/services/monetization";
import { useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

interface SettingRow {
  label: string;
  value: string;
}

const voiceOptions = getSupportedVoices().map((voice) => ({
  id: voice,
  label: voice,
  description: `${voice} narration profile`,
  isPremium: ["Sage", "Aoede", "Charon", "Kore"].includes(voice),
}));

export default function SettingsScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const selectedVoice = useUserStore((state) => state.voicePreference);
  const setVoicePreference = useUserStore((state) => state.setVoicePreference);
  const monetization = useUserStore((state) => state.monetization);
  const setMonetizationState = useUserStore((state) => state.setMonetizationState);
  const profile = useUserStore((state) => state.profile);
  const adPlacement = getAdPlacementConfig();
  const platform: "ios" | "android" = process.env.EXPO_OS === "ios" ? "ios" : "android";
  const revenueCatReady = hasRevenueCatKey(platform);
  const adMobReady = hasAdMobAppId();
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const quotaRatio = profile ? Math.min(1, profile.quota.usedToday / Math.max(profile.quota.dailyLimit, 1)) : 0;

  const planRows: SettingRow[] = [
    { label: "Current Tier", value: monetization.planTier.toUpperCase() },
    {
      label: "Daily Quota",
      value: profile ? `${profile.dailyCount} / ${profile.dailyLimit} used` : "Unknown until profile bootstrap",
    },
    { label: "Entitlement", value: monetization.entitlements.proAccess },
  ];

  const adRows: SettingRow[] = [
    { label: "Interstitial Frequency", value: `Every ${monetization.adPolicy.interstitialFrequency} generations` },
    { label: "Banner Unit ID", value: adPlacement.bannerUnitId || "Missing AdMob banner ID" },
    { label: "Interstitial Unit ID", value: adPlacement.interstitialUnitId || "Missing AdMob interstitial ID" },
  ];

  const handleRefreshEntitlements = async () => {
    if (!revenueCatReady) {
      setRefreshError("RevenueCat key missing for this platform.");
      return;
    }

    try {
      const service = new RevenueCatService();
      const key = getRevenueCatApiKey(platform);
      await service.configure(key);
      const snapshot = await service.getSnapshot();
      setMonetizationState({
        ...monetization,
        entitlements: {
          proAccess: snapshot.entitlementStatus,
        },
        planTier: snapshot.entitlementStatus === "active" ? "pro" : "free",
      });
      setRefreshError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "RevenueCat module unavailable.";
      setRefreshError(message);
    }
  };

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.contentContainer}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle} selectable>
          Sound & Membership
        </Text>
        <Text style={ui.heroSubtitle}>Tune narration style and keep tabs on your plan limits.</Text>
        <View style={styles.heroMetaRow}>
          <Text style={styles.heroChip}>{monetization.planTier.toUpperCase()}</Text>
          <Text style={styles.heroChip}>Entitlement: {monetization.entitlements.proAccess}</Text>
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Voice Selection</Text>
        {voiceOptions.map((voice) => {
          const isSelected = voice.id === selectedVoice;

          return (
            <Pressable
              key={voice.id}
              accessibilityRole="button"
              onPress={() => setVoicePreference(voice.id)}
              style={[styles.voiceOption, isSelected ? styles.voiceOptionSelected : null]}
            >
              <View style={styles.voiceHeader}>
                <Text style={[styles.voiceLabel, isSelected ? styles.voiceLabelSelected : null]}>{voice.label}</Text>
                {voice.isPremium ? <Text style={styles.premiumChip}>PRO</Text> : null}
              </View>
              <Text style={styles.voiceDescription}>{voice.description}</Text>
              {isSelected ? <Text style={styles.selectedBadge}>Selected</Text> : null}
            </Pressable>
          );
        })}
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Plan & Quota</Text>
        {planRows.map((row) => (
          <View key={row.label} style={styles.settingRow}>
            <Text style={styles.settingLabel}>{row.label}</Text>
            <Text style={styles.settingValue}>{row.value}</Text>
          </View>
        ))}
        {profile ? (
          <View style={styles.quotaTrack}>
            <View style={[styles.quotaFill, { width: `${quotaRatio * 100}%` }]} />
          </View>
        ) : null}
        <Pressable
          style={ui.primaryButton}
          onPress={() => void handleRefreshEntitlements()}
        >
          <Text style={ui.primaryButtonText}>
            {revenueCatReady ? "Refresh Entitlements" : "RevenueCat key missing (skipped in dev)"}
          </Text>
        </Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Ads & Runtime</Text>
        {adRows.map((row) => (
          <View key={row.label} style={styles.settingRow}>
            <Text style={styles.settingLabel}>{row.label}</Text>
            <Text style={styles.settingValue}>{row.value}</Text>
          </View>
        ))}
        <View style={styles.runtimeBlock}>
          <View style={styles.runtimeRow}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={styles.runtimeText}>
              Entitlement: {monetization.entitlements.proAccess} • Voice: {selectedVoice}
            </Text>
          </View>
          <Text style={styles.runtimeText}>AdMob runtime: {adMobReady ? "configured" : "testing mode"}</Text>
        </View>
      </View>

      {refreshError ? (
        <View style={ui.errorCard}>
          <Text style={ui.sectionTitle}>Recovery Guidance</Text>
          <Text style={ui.errorText} selectable>
            If refresh fails, verify RevenueCat keys and platform app IDs, then retry entitlement sync.
          </Text>
          <Text style={ui.errorText} selectable>
            Last entitlement sync error: {refreshError}
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    heroMetaRow: {
      flexDirection: "row",
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    heroChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    voiceOption: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 18,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.md,
    },
    voiceOptionSelected: {
      borderColor: palette.accent,
    },
    voiceHeader: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.xxs,
    },
    voiceLabel: {
      color: palette.textPrimary,
      fontSize: 21,
      fontWeight: "800",
    },
    voiceLabelSelected: {
      color: palette.accent,
    },
    voiceDescription: {
      color: palette.textSecondary,
      fontSize: 16,
      lineHeight: 23,
    },
    premiumChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.accent,
      fontSize: 12,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    selectedBadge: {
      color: palette.accent,
      fontSize: 13,
      fontWeight: "700",
      marginTop: spacing.xs,
      textTransform: "uppercase",
    },
    settingRow: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      marginBottom: spacing.sm,
      paddingBottom: spacing.sm,
    },
    settingLabel: {
      color: palette.textMuted,
      fontSize: 13,
      marginBottom: spacing.xxs,
      textTransform: "uppercase",
    },
    settingValue: {
      color: palette.textPrimary,
      fontSize: 17,
      fontWeight: "600",
    },
    quotaTrack: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 999,
      height: 10,
      marginBottom: spacing.md,
      marginTop: spacing.sm,
      overflow: "hidden",
      width: "100%",
    },
    quotaFill: {
      backgroundColor: palette.accent,
      height: "100%",
    },
    runtimeBlock: {
      backgroundColor: palette.accentMuted,
      borderRadius: 14,
      marginTop: spacing.sm,
      padding: spacing.md,
    },
    runtimeRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    runtimeText: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 21,
    },
  });
