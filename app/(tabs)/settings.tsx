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
import { colors, createAppUiStyles, type AppPalette } from "@/src/theme";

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
          Settings
        </Text>
        <Text style={ui.heroSubtitle}>
          Configure voices, plan preferences, and monetization behavior.
        </Text>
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

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Plan & Quota</Text>
        {planRows.map((row) => (
          <View key={row.label} style={styles.settingRow}>
            <Text style={styles.settingLabel}>{row.label}</Text>
            <Text style={styles.settingValue}>{row.value}</Text>
          </View>
        ))}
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
        <Text style={ui.sectionTitle}>Ad Settings</Text>
        {adRows.map((row) => (
          <View key={row.label} style={styles.settingRow}>
            <Text style={styles.settingLabel}>{row.label}</Text>
            <Text style={styles.settingValue}>{row.value}</Text>
          </View>
        ))}
      </View>

      <View style={ui.placeholderCard}>
        <View style={ui.placeholderHeader}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.placeholderTitle}>Runtime Status</Text>
        </View>
        <Text style={ui.bodyText} selectable>
          Current entitlement: {monetization.entitlements.proAccess}. Voice selected: {selectedVoice}.
        </Text>
        <Text style={ui.bodyText} selectable>
          AdMob runtime: {adMobReady ? "configured" : "missing (testing mode)."}
        </Text>
      </View>

      <View style={ui.errorCard}>
        <Text style={ui.sectionTitle}>Recovery Guidance</Text>
        <Text style={ui.errorText} selectable>
          If refresh fails, verify RevenueCat keys and platform app IDs, then retry entitlement sync.
        </Text>
        {refreshError ? (
          <Text style={ui.errorText} selectable>
            Last entitlement sync error: {refreshError}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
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
  });
