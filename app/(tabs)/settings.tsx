import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { ProfileService, getSupportedVoices } from "@/src/services";
import { runtimeConfig } from "@/src/config";
import {
  getAdPlacementConfig,
  getRevenueCatApiKey,
  hasAdMobAppId,
  hasRevenueCatKey,
  RevenueCatService,
} from "@/src/services/monetization";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

interface VoicePreviewConfig {
  label: string;
  sampleUrlEnv: string;
  sampleUrl: string;
}

type ExpoAudioModule = typeof import("expo-av");
type AudioSound = import("expo-av").Audio.Sound;

const EXPO_AV_UNAVAILABLE_PREFIX = "expo-av native module is unavailable in this app binary.";

interface LoadedExpoAudioModule {
  module: ExpoAudioModule | null;
  reason?: string;
}

const profileService = new ProfileService();
const voiceOptions = getSupportedVoices().map((voice) => ({
  id: voice,
  label: voice,
  description: `${voice} narration profile`,
  isPremium: ["Sage", "Aoede", "Charon", "Kore"].includes(voice),
}));

const voicePreviewRows: VoicePreviewConfig[] = [
  {
    label: "Puck",
    sampleUrlEnv: "EXPO_PUBLIC_VOICE_SAMPLE_PUCK_URL",
    sampleUrl: runtimeConfig.voiceSamplePuckUrl,
  },
  {
    label: "Nova",
    sampleUrlEnv: "EXPO_PUBLIC_VOICE_SAMPLE_NOVA_URL",
    sampleUrl: runtimeConfig.voiceSampleNovaUrl,
  },
  {
    label: "Sage",
    sampleUrlEnv: "EXPO_PUBLIC_VOICE_SAMPLE_SAGE_URL",
    sampleUrl: runtimeConfig.voiceSampleSageUrl,
  },
  {
    label: "Aoede",
    sampleUrlEnv: "EXPO_PUBLIC_VOICE_SAMPLE_AOEDE_URL",
    sampleUrl: runtimeConfig.voiceSampleAoedeUrl,
  },
  {
    label: "Charon",
    sampleUrlEnv: "EXPO_PUBLIC_VOICE_SAMPLE_CHARON_URL",
    sampleUrl: runtimeConfig.voiceSampleCharonUrl,
  },
  {
    label: "Kore",
    sampleUrlEnv: "EXPO_PUBLIC_VOICE_SAMPLE_KORE_URL",
    sampleUrl: runtimeConfig.voiceSampleKoreUrl,
  },
];

function loadExpoAudioModule(): LoadedExpoAudioModule {
  try {
    return {
      module: require("expo-av") as ExpoAudioModule,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown load error.";
    return {
      module: null,
      reason: `${EXPO_AV_UNAVAILABLE_PREFIX} ${detail}`,
    };
  }
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const selectedVoice = useUserStore((state) => state.voicePreference);
  const setVoicePreference = useUserStore((state) => state.setVoicePreference);
  const monetization = useUserStore((state) => state.monetization);
  const setMonetizationState = useUserStore((state) => state.setMonetizationState);
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const setUserSession = useUserStore((state) => state.setUserSession);
  const resetAudioState = useAudioStore((state) => state.resetAudioState);

  const adPlacement = getAdPlacementConfig();
  const platform: "ios" | "android" = process.env.EXPO_OS === "ios" ? "ios" : "android";
  const revenueCatReady = hasRevenueCatKey(platform);
  const adMobReady = hasAdMobAppId();
  const isAdmin = profile?.role === "admin" || profile?.role === "owner";

  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [previewLoadingVoice, setPreviewLoadingVoice] = useState<string | null>(null);
  const [activePreviewVoice, setActivePreviewVoice] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewSoundRef = useRef<AudioSound | null>(null);

  const quotaRatio = profile ? Math.min(1, profile.quota.usedToday / Math.max(profile.quota.dailyLimit, 1)) : 0;

  const adminPlanRows = useMemo(
    () => [
      { label: "Session", value: isAnonymous ? "Anonymous" : "Signed in" },
      { label: "Current Tier", value: monetization.planTier.toUpperCase() },
      {
        label: "Daily Quota",
        value: profile ? `${profile.dailyCount} / ${profile.dailyLimit} used` : "Profile unavailable",
      },
      { label: "Entitlement", value: monetization.entitlements.proAccess },
    ],
    [isAnonymous, monetization.entitlements.proAccess, monetization.planTier, profile]
  );

  const adRows = useMemo(
    () => [
      { label: "Interstitial Frequency", value: `Every ${monetization.adPolicy.interstitialFrequency} generations` },
      { label: "Banner Unit ID", value: adPlacement.bannerUnitId || "Missing AdMob banner ID" },
      { label: "Interstitial Unit ID", value: adPlacement.interstitialUnitId || "Missing AdMob interstitial ID" },
    ],
    [adPlacement.bannerUnitId, adPlacement.interstitialUnitId, monetization.adPolicy.interstitialFrequency]
  );

  const stopVoicePreview = useCallback(async () => {
    if (previewSoundRef.current) {
      await previewSoundRef.current.unloadAsync();
      previewSoundRef.current = null;
    }
    setActivePreviewVoice(null);
  }, []);

  useEffect(() => {
    return () => {
      void stopVoicePreview();
    };
  }, [stopVoicePreview]);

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

  const handleSignIn = async (mode: "signin" | "signup") => {
    const trimmedEmail = authEmail.trim();
    if (!trimmedEmail || !authPassword) {
      setAuthMessage("Enter both email and password.");
      return;
    }

    setAuthLoading(true);
    setAuthMessage(null);
    try {
      const nextProfile =
        mode === "signup"
          ? await profileService.signUpWithEmail(trimmedEmail, authPassword)
          : await profileService.signInWithEmail(trimmedEmail, authPassword);

      setUserSession({
        userId: nextProfile.id,
        isAnonymous: false,
        profile: nextProfile,
      });
      setAuthMessage(
        mode === "signup"
          ? "Account created. Check your inbox and verify your email before your next sign-in."
          : "Signed in successfully."
      );
      setAuthPassword("");
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    setAuthMessage(null);
    try {
      await profileService.signOut();
      const anonymousSession = await profileService.bootstrapSession();
      resetAudioState();
      setUserSession({
        userId: anonymousSession.profile.id,
        isAnonymous: anonymousSession.isAnonymous,
        profile: anonymousSession.profile,
      });
      setAuthMessage("Signed out. Running in anonymous mode.");
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Could not sign out.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVoicePreviewPress = async (voicePreview: VoicePreviewConfig) => {
    if (voicePreview.sampleUrl.length === 0) {
      setPreviewError(`Set ${voicePreview.sampleUrlEnv} in .env to enable this preview.`);
      return;
    }

    setPreviewError(null);
    if (activePreviewVoice === voicePreview.label) {
      await stopVoicePreview();
      return;
    }

    setPreviewLoadingVoice(voicePreview.label);
    try {
      const loaded = loadExpoAudioModule();
      if (!loaded.module) {
        throw new Error(loaded.reason ?? EXPO_AV_UNAVAILABLE_PREFIX);
      }

      await loaded.module.Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        staysActiveInBackground: false,
        playThroughEarpieceAndroid: false,
      });

      if (previewSoundRef.current) {
        await previewSoundRef.current.unloadAsync();
        previewSoundRef.current = null;
      }

      const { sound } = await loaded.module.Audio.Sound.createAsync(
        { uri: voicePreview.sampleUrl },
        { shouldPlay: true },
        (status) => {
          if (status.isLoaded && status.didJustFinish) {
            void stopVoicePreview();
          }
          if (!status.isLoaded && status.error) {
            setPreviewError(status.error);
            void stopVoicePreview();
          }
        }
      );

      previewSoundRef.current = sound;
      setActivePreviewVoice(voicePreview.label);
    } catch (error) {
      setPreviewError(error instanceof Error ? error.message : `Could not play ${voicePreview.label} preview audio.`);
      setActivePreviewVoice(null);
    } finally {
      setPreviewLoadingVoice((current) => (current === voicePreview.label ? null : current));
    }
  };

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xxxl }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle} selectable>
          Sound & Membership
        </Text>
        <Text style={ui.heroSubtitle}>Tune voices, control your account, and manage plan access.</Text>
        <View style={styles.heroMetaRow}>
          <Text style={styles.heroChip}>{isAnonymous ? "ANONYMOUS" : "SIGNED IN"}</Text>
          <Text style={styles.heroChip}>Voice: {selectedVoice}</Text>
        </View>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Account</Text>
        <Text style={ui.bodyText}>
          {isAnonymous
            ? "Sign in to save playlists and library to your account."
            : "Signed in and syncing your library and preferences."}
        </Text>
        {isAnonymous ? (
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.bottom + 88}>
            <>
              <TextInput
                style={ui.input}
                value={authEmail}
                onChangeText={setAuthEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="Email"
                placeholderTextColor={palette.textMuted}
                returnKeyType="next"
              />
              <TextInput
                style={ui.input}
                value={authPassword}
                onChangeText={setAuthPassword}
                secureTextEntry
                autoCapitalize="none"
                placeholder="Password"
                placeholderTextColor={palette.textMuted}
                returnKeyType="done"
                onSubmitEditing={() => void handleSignIn("signin")}
              />
              <View style={styles.authActionRow}>
                <Pressable
                  style={[ui.primaryButton, styles.authButton]}
                  onPress={() => void handleSignIn("signin")}
                  disabled={authLoading}
                >
                  <Text style={ui.primaryButtonText}>{authLoading ? "Working…" : "Sign In"}</Text>
                </Pressable>
                <Pressable
                  style={[ui.secondaryButton, styles.authButton]}
                  onPress={() => void handleSignIn("signup")}
                  disabled={authLoading}
                >
                  <Text style={ui.secondaryButtonText}>Create Account</Text>
                </Pressable>
              </View>
            </>
          </KeyboardAvoidingView>
        ) : (
          <Pressable style={ui.secondaryButton} onPress={() => void handleSignOut()} disabled={authLoading}>
            <Text style={ui.secondaryButtonText}>{authLoading ? "Signing out…" : "Sign Out"}</Text>
          </Pressable>
        )}
        {authMessage ? <Text style={styles.authMessage}>{authMessage}</Text> : null}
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
        <Text style={ui.sectionTitle}>Voice Previews</Text>
        <Text style={ui.bodyText}>Add preview audio URLs in `.env` and test each voice directly in-app.</Text>
        {voicePreviewRows.map((row) => {
          const hasSample = row.sampleUrl.length > 0;
          const isPreviewLoading = previewLoadingVoice === row.label;
          const isPreviewActive = activePreviewVoice === row.label;
          const previewButtonLabel = !hasSample ? "Set URL" : isPreviewLoading ? "Loading…" : isPreviewActive ? "Stop" : "Play";

          return (
            <View key={row.label} style={styles.settingRow}>
              <View style={styles.voicePreviewHeader}>
                <Text style={styles.settingLabel}>{row.label}</Text>
                <Pressable
                  style={[styles.previewButton, isPreviewActive ? styles.previewButtonActive : null]}
                  onPress={() => void handleVoicePreviewPress(row)}
                  disabled={isPreviewLoading}
                >
                  <Text style={styles.previewButtonText}>{previewButtonLabel}</Text>
                </Pressable>
              </View>
              <Text style={styles.settingValue} numberOfLines={2} selectable>
                {row.sampleUrl || `Set ${row.sampleUrlEnv}`}
              </Text>
            </View>
          );
        })}
        {previewError ? <Text style={styles.voicePreviewError}>{previewError}</Text> : null}
      </View>

      {isAdmin ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Plan & Quota</Text>
          {adminPlanRows.map((row) => (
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
          <Pressable style={ui.primaryButton} onPress={() => void handleRefreshEntitlements()}>
            <Text style={ui.primaryButtonText}>
              {revenueCatReady ? "Refresh Entitlements" : "RevenueCat key missing (skipped in dev)"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {isAdmin ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Ads & Runtime (Admin)</Text>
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
      ) : null}

      {refreshError && isAdmin ? (
        <View style={ui.errorCard}>
          <Text style={ui.sectionTitle}>Recovery Guidance</Text>
          <Text style={ui.errorText} selectable>
            Verify RevenueCat keys and platform app IDs, then retry entitlement sync.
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
    authActionRow: {
      columnGap: spacing.sm,
      flexDirection: "row",
      marginTop: spacing.xs,
    },
    authButton: {
      flex: 1,
      marginTop: 0,
      minHeight: 46,
    },
    authMessage: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.sm,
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
      fontSize: 15,
      fontWeight: "600",
    },
    voicePreviewHeader: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.xxs,
    },
    previewButton: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 32,
      minWidth: 68,
      paddingHorizontal: spacing.sm,
    },
    previewButtonActive: {
      borderColor: palette.accent,
    },
    previewButtonText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    voicePreviewError: {
      color: palette.danger,
      fontSize: 13,
      marginTop: spacing.xs,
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
