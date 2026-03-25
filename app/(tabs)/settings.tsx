import { Platform } from "react-native";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import {
  getAdPlacementConfig,
  getRevenueCatApiKey,
  getSupportedVoices,
  hasAdMobAppId,
  hasRevenueCatKey,
  RevenueCatService,
} from "@/src/services";
import { useUserStore } from "@/src/store";
import { colors, type AppPalette } from "@/src/theme/colors";
import type { VoiceId } from "@/src/types";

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
  const styles = useMemo(() => createStyles(palette), [palette]);
  const selectedVoice = useUserStore((state) => state.voicePreference);
  const setVoicePreference = useUserStore((state) => state.setVoicePreference);
  const monetization = useUserStore((state) => state.monetization);
  const setMonetizationState = useUserStore((state) => state.setMonetizationState);
  const profile = useUserStore((state) => state.profile);
  const adPlacement = getAdPlacementConfig();
  const platform = Platform.OS === "ios" ? "ios" : "android";
  const revenueCatReady = hasRevenueCatKey(platform);
  const adMobReady = hasAdMobAppId();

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
      return;
    }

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
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.contentContainer}>
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>Settings</Text>
        <Text style={styles.heroSubtitle}>
          Configure voices, plan preferences, and monetization behavior.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Voice Selection</Text>
        {voiceOptions.map((voice) => {
          const isSelected = voice.id === selectedVoice;

          return (
            <Pressable
              key={voice.id}
              accessibilityRole="button"
              onPress={() => setVoicePreference(voice.id as VoiceId)}
              style={[styles.voiceOption, isSelected ? styles.voiceOptionSelected : null]}
            >
              <View style={styles.voiceHeader}>
                <Text style={[styles.voiceLabel, isSelected ? styles.voiceLabelSelected : null]}>
                  {voice.label}
                </Text>
                {voice.isPremium ? <Text style={styles.premiumChip}>PRO</Text> : null}
              </View>
              <Text style={styles.voiceDescription}>{voice.description}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Plan & Quota</Text>
        {planRows.map((row) => (
          <View key={row.label} style={styles.settingRow}>
            <Text style={styles.settingLabel}>{row.label}</Text>
            <Text style={styles.settingValue}>{row.value}</Text>
          </View>
        ))}
        <Pressable style={styles.refreshButton} onPress={() => void handleRefreshEntitlements()}>
          <Text style={styles.refreshButtonText}>
            {revenueCatReady ? "Refresh Entitlements" : "RevenueCat key missing (skipped in dev)"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Ad Settings</Text>
        {adRows.map((row) => (
          <View key={row.label} style={styles.settingRow}>
            <Text style={styles.settingLabel}>{row.label}</Text>
            <Text style={styles.settingValue}>{row.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.placeholderCard}>
        <View style={styles.placeholderHeader}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={styles.placeholderTitle}>Runtime Status</Text>
        </View>
        <Text style={styles.bodyText}>
          Current entitlement: {monetization.entitlements.proAccess}. Voice selected: {selectedVoice}.
        </Text>
        <Text style={styles.bodyText}>AdMob runtime: {adMobReady ? "configured" : "missing (testing mode)."}</Text>
      </View>

      <View style={styles.errorCard}>
        <Text style={styles.sectionTitle}>Recovery Guidance</Text>
        <Text style={styles.errorText}>
          If refresh fails, verify RevenueCat keys and platform app IDs, then retry entitlement sync.
        </Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: palette.background,
    },
    refreshButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      marginTop: 8,
      paddingVertical: 10,
    },
    refreshButtonText: {
      color: "#FFFFFF",
      fontSize: 13,
      fontWeight: "700",
    },
    contentContainer: {
      padding: 16,
      paddingBottom: 28,
    },
    heroCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    heroTitle: {
      color: palette.textPrimary,
      fontSize: 24,
      fontWeight: "700",
      marginBottom: 8,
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
      marginBottom: 12,
      padding: 16,
    },
    sectionTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
      marginBottom: 10,
    },
    voiceOption: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      marginBottom: 10,
      padding: 12,
    },
    voiceOptionSelected: {
      borderColor: palette.accent,
    },
    voiceHeader: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 4,
    },
    voiceLabel: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
    },
    voiceLabelSelected: {
      color: palette.accent,
    },
    voiceDescription: {
      color: palette.textSecondary,
      fontSize: 13,
      lineHeight: 18,
    },
    premiumChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.accent,
      fontSize: 11,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    settingRow: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      marginBottom: 10,
      paddingBottom: 10,
    },
    settingLabel: {
      color: palette.textMuted,
      fontSize: 12,
      marginBottom: 3,
      textTransform: "uppercase",
    },
    settingValue: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "600",
    },
    placeholderCard: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    placeholderHeader: {
      alignItems: "center",
      flexDirection: "row",
      marginBottom: 10,
    },
    placeholderTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
      marginLeft: 8,
    },
    bodyText: {
      color: palette.textSecondary,
      fontSize: 14,
      lineHeight: 20,
    },
    errorCard: {
      backgroundColor: palette.surface,
      borderColor: palette.danger,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    errorText: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
    },
  });
