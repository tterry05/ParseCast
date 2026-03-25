import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { AdminService } from "@/src/services";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useUserStore } from "@/src/store";
import { colors, type AppPalette } from "@/src/theme/colors";

const adminService = new AdminService();

export default function AdminScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const role = useUserStore((state) => state.profile?.role ?? "user");
  const isAdmin = role === "admin" || role === "owner";
  const isOwner = role === "owner";
  const [statusMessage, setStatusMessage] = useState("Ready.");
  const [configKey, setConfigKey] = useState("cache_precedence_mode");
  const [configValue, setConfigValue] = useState("\"return_cached_any_voice\"");

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Admin action failed.");
    }
  };

  if (!isAdmin) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={styles.heroTitle}>Admin Access Required</Text>
        <Text style={styles.bodyText}>This tab is visible only for admin/owner roles.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.contentContainer}>
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>Admin Control Plane</Text>
        <Text style={styles.heroSubtitle}>
          Role: {role}. Owner-only actions require explicit owner role and backend audit enforcement.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Remote Config Update</Text>
        <TextInput
          style={styles.input}
          value={configKey}
          onChangeText={setConfigKey}
          autoCapitalize="none"
          placeholder="config key"
          placeholderTextColor={palette.textMuted}
        />
        <TextInput
          style={styles.input}
          value={configValue}
          onChangeText={setConfigValue}
          autoCapitalize="none"
          placeholder="json value"
          placeholderTextColor={palette.textMuted}
        />
        <Pressable
          style={styles.button}
          onPress={() =>
            void run(async () => {
              const parsedValue = JSON.parse(configValue) as unknown;
              const result = await adminService.updateConfig({ key: configKey, value: parsedValue });
              if (result.error) {
                throw new Error(result.error.detail ?? result.error.title);
              }
              setStatusMessage(`Config updated at ${result.data.updatedAt}`);
            })
          }
        >
          <Text style={styles.buttonText}>Update Config</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Operations</Text>
        <Pressable
          style={styles.buttonSecondary}
          onPress={() =>
            void run(async () => {
              const result = await adminService.runCurationNow({ dryRun: false });
              if (result.error) {
                throw new Error(result.error.detail ?? result.error.title);
              }
              setStatusMessage("Curation run triggered.");
            })
          }
        >
          <Text style={styles.buttonSecondaryText}>Run Curation Now</Text>
        </Pressable>
        <Pressable
          style={styles.buttonSecondary}
          onPress={() =>
            void run(async () => {
              const result = await adminService.updateFeatureFlag({ key: "hot_stories_enabled", enabled: true });
              if (result.error) {
                throw new Error(result.error.detail ?? result.error.title);
              }
              setStatusMessage("Feature flag updated.");
            })
          }
        >
          <Text style={styles.buttonSecondaryText}>Enable Hot Stories</Text>
        </Pressable>
        <Pressable
          style={[styles.buttonDanger, !isOwner ? styles.disabled : null]}
          disabled={!isOwner}
          onPress={() =>
            void run(async () => {
              const result = await adminService.toggleKillSwitch({
                enabled: true,
                reason: "Manual intervention by owner",
              });
              if (result.error) {
                throw new Error(result.error.detail ?? result.error.title);
              }
              setStatusMessage("Kill switch enabled.");
            })
          }
        >
          <Text style={styles.buttonText}>Owner: Enable Kill Switch</Text>
        </Pressable>
      </View>

      <View style={styles.statusCard}>
        <Text style={styles.sectionTitle}>Status</Text>
        <Text style={styles.bodyText}>{statusMessage}</Text>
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
    centered: {
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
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
      textAlign: "center",
    },
    heroSubtitle: {
      color: palette.textSecondary,
      fontSize: 14,
      lineHeight: 20,
    },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
      gap: 10,
    },
    statusCard: {
      backgroundColor: palette.accentMuted,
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
    },
    input: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 14,
      minHeight: 42,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    button: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      paddingVertical: 10,
    },
    buttonText: {
      color: "#FFFFFF",
      fontSize: 13,
      fontWeight: "700",
    },
    buttonSecondary: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      paddingVertical: 10,
    },
    buttonSecondaryText: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
    },
    buttonDanger: {
      alignItems: "center",
      backgroundColor: palette.danger,
      borderRadius: 10,
      paddingVertical: 10,
    },
    disabled: {
      opacity: 0.45,
    },
    bodyText: {
      color: palette.textSecondary,
      fontSize: 14,
      lineHeight: 20,
    },
  });
