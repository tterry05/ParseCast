import { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { downloadCacheService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { PRIVACY_POLICY_URL, TERMS_AND_CONDITIONS_URL } from "@/src/features/trust";

async function openExternalUrl(url: string, label: string): Promise<void> {
  const supported = await Linking.canOpenURL(url);
  if (!supported) {
    throw new Error(`Couldn't open ${label} link.`);
  }

  await Linking.openURL(url);
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const blockBadLanguageEnabled = useUserStore((state) => state.blockBadLanguageEnabled);
  const setBlockBadLanguageEnabled = useUserStore((state) => state.setBlockBadLanguageEnabled);
  const playbackSpeed = useAudioStore((state) => state.playbackSpeed);
  const setPlaybackSpeed = useAudioStore((state) => state.setPlaybackSpeed);
  const [isClearingDownloads, setIsClearingDownloads] = useState(false);
  const handleClearAllDownloadsPress = useCallback(() => {
    if (isClearingDownloads) {
      return;
    }

    Alert.alert("Clear all downloads?", "This removes cached .mp3 and .wav files from this device.", [
      {
        style: "cancel",
        text: "Cancel",
      },
      {
        style: "destructive",
        text: "Clear Downloads",
        onPress: () => {
          setIsClearingDownloads(true);
          void downloadCacheService
            .clearLocalCache()
            .then((removedCount) => {
              const fileLabel = removedCount === 1 ? "file" : "files";
              Alert.alert("Downloads cleared", `Removed ${removedCount} audio ${fileLabel} from local storage.`);
            })
            .catch((error: unknown) => {
              const message = error instanceof Error ? error.message : "Could not clear downloads right now.";
              Alert.alert("Clear downloads failed", message);
            })
            .finally(() => {
              setIsClearingDownloads(false);
            });
        },
      },
    ]);
  }, [isClearingDownloads]);

  const handleBlockBadLanguageToggle = useCallback(() => {
    const nextValue = !blockBadLanguageEnabled;
    setBlockBadLanguageEnabled(nextValue);
  }, [blockBadLanguageEnabled, setBlockBadLanguageEnabled]);

  const handleBlockBadLanguageSwitchChange = useCallback(
    (nextValue: boolean) => {
      setBlockBadLanguageEnabled(nextValue);
    },
    [setBlockBadLanguageEnabled]
  );

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.contentContainer, { paddingTop: 0, paddingBottom: insets.bottom + spacing.xxxl }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
    >
      <SettingsHero ui={ui} insets={insets} />

      <View style={{ paddingHorizontal: spacing.md }}>
        <QuickAccessSection
          ui={ui}
          styles={styles}
          palette={palette}
          blockBadLanguageEnabled={blockBadLanguageEnabled}
          handleBlockBadLanguageToggle={handleBlockBadLanguageToggle}
          handleBlockBadLanguageSwitchChange={handleBlockBadLanguageSwitchChange}
        />

        <PlaybackSection
          ui={ui}
          styles={styles}
          playbackSpeed={playbackSpeed}
          setPlaybackSpeed={setPlaybackSpeed}
        />

        <GenerationVoiceOwnershipSection ui={ui} />

        <TrustLegalSection ui={ui} />

        <StorageSection
          ui={ui}
          styles={styles}
          isClearingDownloads={isClearingDownloads}
          handleClearAllDownloadsPress={handleClearAllDownloadsPress}
        />
      </View>
    </ScrollView>
  );
}

function SettingsHero({ ui, insets }: { ui: any; insets: any }) {
  return (
    <View style={[ui.headingContainer, { paddingTop: insets.top + spacing.sm, marginBottom: spacing.md }]}>
      <Text style={ui.headingTitle} selectable>
        Sound & Membership
      </Text>
      <Text style={ui.headingSubtitle}>Manage your playback settings and account.</Text>
    </View>
  );
}

function QuickAccessSection({
  ui,
  styles,
  palette,
  blockBadLanguageEnabled,
  handleBlockBadLanguageToggle,
  handleBlockBadLanguageSwitchChange,
}: {
  ui: any;
  styles: any;
  palette: AppPalette;
  blockBadLanguageEnabled: boolean;
  handleBlockBadLanguageToggle: () => void;
  handleBlockBadLanguageSwitchChange: (val: boolean) => void;
}) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Quick Access</Text>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: blockBadLanguageEnabled }}
        style={[styles.badLanguageToggleRow, blockBadLanguageEnabled ? styles.badLanguageToggleRowActive : null, { marginTop: 0, marginBottom: spacing.md }]}
        onPress={handleBlockBadLanguageToggle}
      >
        <View style={styles.badLanguageToggleTextWrap}>
          <Text style={styles.badLanguageToggleTitle}>Block bad language</Text>
          <Text style={styles.badLanguageToggleStatus}>{blockBadLanguageEnabled ? "On" : "Off"}</Text>
        </View>
        <Switch
          value={blockBadLanguageEnabled}
          onValueChange={handleBlockBadLanguageSwitchChange}
          trackColor={{ false: palette.border, true: palette.accent }}
          thumbColor={blockBadLanguageEnabled ? "#000000" : "#f4f3f4"}
        />
      </Pressable>
    </View>
  );
}

function PlaybackSection({
  ui,
  styles,
  playbackSpeed,
  setPlaybackSpeed,
}: {
  ui: any;
  styles: any;
  playbackSpeed: number;
  setPlaybackSpeed: (speed: number) => void;
}) {
  const speeds = [0.8, 1.0, 1.25, 1.5, 2.0];
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Playback Settings</Text>
      <Text style={ui.bodyText}>Select your default playback speed.</Text>
      <View style={styles.playbackSpeedContainer}>
        {speeds.map((speed) => {
          const isSelected = playbackSpeed === speed;
          return (
            <Pressable
              key={speed}
              style={[styles.speedOption, isSelected ? styles.speedOptionSelected : null]}
              onPress={() => setPlaybackSpeed(speed)}
            >
              <Text style={[styles.speedOptionText, isSelected ? styles.speedOptionTextSelected : null]}>
                {speed}x
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function GenerationVoiceOwnershipSection({ ui }: { ui: any }) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Generation Voice Selection</Text>
      <Text style={ui.bodyText}>
        Voice selection for new generations now lives on the Create screen.
      </Text>
      <Text style={ui.bodyText}>
        Choose narration or podcast mode there, then pick voices and preview samples before submitting.
      </Text>
    </View>
  );
}

function TrustLegalSection({ ui }: { ui: any }) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Trust & Legal</Text>
      <Pressable
        style={ui.secondaryButton}
        onPress={() => {
          void openExternalUrl(PRIVACY_POLICY_URL, "Privacy Policy").catch((error: unknown) => {
            const message = error instanceof Error ? error.message : "Could not open Privacy Policy link.";
            Alert.alert("Unable to open link", message);
          });
        }}
      >
        <Text style={ui.secondaryButtonText}>Open Privacy Policy</Text>
      </Pressable>
      <Pressable
        style={ui.secondaryButton}
        onPress={() => {
          void openExternalUrl(TERMS_AND_CONDITIONS_URL, "Terms & Conditions").catch((error: unknown) => {
            const message = error instanceof Error ? error.message : "Could not open Terms link.";
            Alert.alert("Unable to open link", message);
          });
        }}
      >
        <Text style={ui.secondaryButtonText}>Open Terms & Conditions</Text>
      </Pressable>
    </View>
  );
}

function StorageSection({
  ui,
  styles,
  isClearingDownloads,
  handleClearAllDownloadsPress,
}: {
  ui: any;
  styles: any;
  isClearingDownloads: boolean;
  handleClearAllDownloadsPress: () => void;
}) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Storage</Text>
      <Text style={ui.bodyText}>Remove downloaded audio files from your local device storage.</Text>
      <Pressable
        style={[ui.secondaryButton, isClearingDownloads ? styles.clearDownloadsButtonDisabled : null]}
        onPress={handleClearAllDownloadsPress}
        disabled={isClearingDownloads}
      >
        <Text style={ui.secondaryButtonText}>{isClearingDownloads ? "Clearing Downloads..." : "Clear All Downloads"}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    playbackSpeedContainer: {
      flexDirection: "row",
      flexWrap: "nowrap",
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    speedOption: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      flex: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: spacing.xs,
    },
    speedOptionSelected: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    speedOptionText: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "600",
    },
    speedOptionTextSelected: {
      color: palette.accent,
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
    voiceOptionLocked: {
      borderColor: palette.warning,
      opacity: 0.72,
    },
    voiceRow: {
      alignItems: "center",
      columnGap: spacing.sm,
      flexDirection: "row",
    },
    voiceSelectArea: {
      alignItems: "center",
      columnGap: spacing.sm,
      flex: 1,
      flexDirection: "row",
    },
    voiceSelectAreaDisabled: {
      opacity: 0.9,
    },
    selectionIndicator: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 2,
      height: 18,
      width: 18,
    },
    selectionIndicatorSelected: {
      backgroundColor: palette.accent,
      borderColor: palette.accent,
    },
    selectionIndicatorLocked: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.textMuted,
    },
    voiceTextBlock: {
      flex: 1,
    },
    voiceHeader: {
      alignItems: "flex-start",
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: spacing.sm,
      rowGap: spacing.xxs,
    },
    voiceBadges: {
      alignItems: "center",
      columnGap: spacing.xs,
      flexDirection: "row",
      flexShrink: 1,
      flexWrap: "wrap",
      rowGap: spacing.xxs,
    },
    voiceLabel: {
      color: palette.textPrimary,
      flexShrink: 1,
      fontSize: 20,
      fontWeight: "800",
      minWidth: 0,
    },
    voiceLabelSelected: {
      color: palette.accent,
    },
    voiceDescription: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 21,
      marginTop: spacing.xxs,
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
    previewControlButton: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 40,
      minWidth: 74,
      paddingHorizontal: spacing.md,
    },
    previewControlButtonActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    previewControlButtonDisabled: {
      backgroundColor: palette.surfaceElevated,
      opacity: 0.55,
    },
    previewControlButtonText: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    previewControlButtonTextActive: {
      color: palette.accent,
    },
    previewControlButtonTextDisabled: {
      color: palette.textMuted,
    },
    lockedVoiceHint: {
      color: palette.textMuted,
      fontSize: 12,
      marginTop: spacing.sm,
    },
    voicePreviewError: {
      color: palette.danger,
      fontSize: 13,
      marginTop: spacing.xs,
    },
    badLanguageToggleRow: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 14,
      borderWidth: 1,
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    badLanguageToggleRowActive: {
      borderColor: palette.accent,
    },
    badLanguageToggleTextWrap: {
      flex: 1,
      marginRight: spacing.sm,
    },
    badLanguageToggleTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
    },
    badLanguageToggleStatus: {
      color: palette.textMuted,
      fontSize: 12,
      marginTop: spacing.xxs,
      textTransform: "uppercase",
    },
    clearDownloadsButtonDisabled: {
      opacity: 0.65,
    },
  });
