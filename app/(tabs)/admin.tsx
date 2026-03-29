import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { OPERATIONS_FLAGS } from "@/src/config";
import { AdminService } from "@/src/services";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useUserStore } from "@/src/store";
import { colors, createAppUiStyles, type AppPalette } from "@/src/theme";

const adminService = new AdminService();

interface GeminiModelOption {
  id: string;
  label: string;
  rpm: number;
  tpm: number;
  rpd: number;
}

const recommendedModelPreset = {
  textModel: "gemini-3.1-flash-lite",
  ttsModel: "gemini-2.5-flash-preview-tts",
};

const textModelOptions: GeminiModelOption[] = [
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite", rpm: 15, tpm: 250_000, rpd: 500 },
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite", rpm: 10, tpm: 250_000, rpd: 20 },
  { id: "gemini-3-flash", label: "Gemini 3 Flash", rpm: 5, tpm: 250_000, rpd: 20 },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", rpm: 5, tpm: 250_000, rpd: 20 },
];

const ttsModelOptions: GeminiModelOption[] = [
  {
    id: "gemini-2.5-flash-preview-tts",
    label: "Gemini 2.5 Flash TTS (preview id)",
    rpm: 3,
    tpm: 10_000,
    rpd: 10,
  },
  { id: "gemini-2.5-flash-tts", label: "Gemini 2.5 Flash TTS", rpm: 3, tpm: 10_000, rpd: 10 },
];

const manualPickTemplate = JSON.stringify(
  [
    { rank: 1, episodeId: "", title: "Story title", subreddit: "r/example", reason: "Why this is pick #1" },
    { rank: 2, episodeId: "", title: "Story title", subreddit: "r/example", reason: "Why this is pick #2" },
    { rank: 3, episodeId: "", title: "Story title", subreddit: "r/example", reason: "Why this is pick #3" },
    { rank: 4, episodeId: "", title: "Story title", subreddit: "r/example", reason: "Why this is pick #4" },
    { rank: 5, episodeId: "", title: "Story title", subreddit: "r/example", reason: "Why this is pick #5" },
  ],
  null,
  2
);

function formatRateLimit(value: number): string {
  if (value >= 1_000_000) {
    return `${Math.round(value / 1_000_000)}M`;
  }

  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}K`;
  }

  return `${value}`;
}

function toRateLabel(option: GeminiModelOption): string {
  return `RPM ${option.rpm} | TPM ${formatRateLimit(option.tpm)} | RPD ${formatRateLimit(option.rpd)}`;
}

export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const role = useUserStore((state) => state.profile?.role ?? "user");
  const isAdmin = role === "admin" || role === "owner";
  const isOwner = role === "owner";
  const [statusMessage, setStatusMessage] = useState("Ready.");
  const [configKey, setConfigKey] = useState("cache_precedence_mode");
  const [configValue, setConfigValue] = useState("\"return_cached_any_voice\"");
  const [geminiTextModel, setGeminiTextModel] = useState(recommendedModelPreset.textModel);
  const [geminiTtsModel, setGeminiTtsModel] = useState(recommendedModelPreset.ttsModel);
  const [latestRunId, setLatestRunId] = useState<string>("");
  const [manualPicksPayload, setManualPicksPayload] = useState<string>(manualPickTemplate);

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Admin action failed.");
    }
  };

  const updateRemoteConfig = async (key: string, value: unknown) => {
    const result = await adminService.updateConfig({ key, value });
    if (result.error) {
      throw new Error(result.error.detail ?? result.error.title);
    }

    return result.data.updatedAt;
  };

  if (!isAdmin) {
    return (
      <View style={[ui.screen, styles.centered]} collapsable={false}>
        <Text style={styles.centerTitle} selectable>
          Admin Access Required
        </Text>
        <Text style={ui.bodyText} selectable>
          This tab is visible only for admin/owner roles.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[
        ui.contentContainer,
        {
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 40,
        },
      ]}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={ui.heroCard}>
        <Text style={styles.heroTitle} selectable>
          Admin Control Plane
        </Text>
        <Text style={ui.heroSubtitle} selectable>
          Role: {role}. Owner-only actions require explicit owner role and backend audit enforcement.
        </Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Gemini Model Controls</Text>
        <Text style={ui.bodyText} selectable>
          Prefilled from current allowed-rate models. Recommended text model is Gemini 3.1 Flash Lite.
        </Text>

        <Text style={styles.subSectionTitle}>Text Model</Text>
        <TextInput
          style={ui.input}
          value={geminiTextModel}
          onChangeText={setGeminiTextModel}
          autoCapitalize="none"
          placeholder="gemini text model id"
          placeholderTextColor={palette.textMuted}
        />
        <View style={styles.optionList}>
          {textModelOptions.map((option) => (
            <Pressable
              key={option.id}
              style={[
                styles.optionCard,
                geminiTextModel === option.id ? styles.optionCardSelected : null,
              ]}
              onPress={() => setGeminiTextModel(option.id)}
            >
              <Text style={styles.optionTitle}>{option.label}</Text>
              <Text style={styles.optionMeta}>{toRateLabel(option)}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.subSectionTitle}>TTS Model</Text>
        <TextInput
          style={ui.input}
          value={geminiTtsModel}
          onChangeText={setGeminiTtsModel}
          autoCapitalize="none"
          placeholder="gemini tts model id"
          placeholderTextColor={palette.textMuted}
        />
        <View style={styles.optionList}>
          {ttsModelOptions.map((option) => (
            <Pressable
              key={option.id}
              style={[
                styles.optionCard,
                geminiTtsModel === option.id ? styles.optionCardSelected : null,
              ]}
              onPress={() => setGeminiTtsModel(option.id)}
            >
              <Text style={styles.optionTitle}>{option.label}</Text>
              <Text style={styles.optionMeta}>{toRateLabel(option)}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          style={ui.secondaryButton}
          onPress={() =>
            void run(async () => {
              setGeminiTextModel(recommendedModelPreset.textModel);
              setGeminiTtsModel(recommendedModelPreset.ttsModel);
              await updateRemoteConfig("gemini_text_model", recommendedModelPreset.textModel);
              const updatedAt = await updateRemoteConfig("gemini_tts_model", recommendedModelPreset.ttsModel);
              setStatusMessage(`Recommended Gemini models applied at ${updatedAt}`);
            })
          }
        >
          <Text style={ui.secondaryButtonText}>Apply Recommended Model Pair</Text>
        </Pressable>

        <Pressable
          style={ui.primaryButton}
          onPress={() =>
            void run(async () => {
              await updateRemoteConfig("gemini_text_model", geminiTextModel.trim());
              const updatedAt = await updateRemoteConfig("gemini_tts_model", geminiTtsModel.trim());
              setStatusMessage(`Gemini model config updated at ${updatedAt}`);
            })
          }
        >
          <Text style={ui.primaryButtonText}>Save Gemini Models</Text>
        </Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Remote Config Update</Text>
        <TextInput
          style={ui.input}
          value={configKey}
          onChangeText={setConfigKey}
          autoCapitalize="none"
          placeholder="config key"
          placeholderTextColor={palette.textMuted}
        />
        <TextInput
          style={ui.input}
          value={configValue}
          onChangeText={setConfigValue}
          autoCapitalize="none"
          placeholder="json value"
          placeholderTextColor={palette.textMuted}
        />
        <Pressable
          style={ui.primaryButton}
          onPress={() =>
            void run(async () => {
              const parsedValue = JSON.parse(configValue) as unknown;
              const updatedAt = await updateRemoteConfig(configKey, parsedValue);
              setStatusMessage(`Config updated at ${updatedAt}`);
            })
          }
        >
          <Text style={ui.primaryButtonText}>Update Config</Text>
        </Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Operations</Text>
        <Pressable
          style={ui.secondaryButton}
          onPress={() =>
            void run(async () => {
              const result = await adminService.runCurationNow({ dryRun: false });
              if (result.error) {
                throw new Error(result.error.detail ?? result.error.title);
              }
              const runId = result.data.runId?.trim() ?? "";
              const candidateCount = typeof result.data.candidateCount === "number" ? result.data.candidateCount : null;
              if (runId) {
                setLatestRunId(runId);
                if (candidateCount !== null && candidateCount > 0) {
                  setStatusMessage(`Curation run triggered (${runId}) with ${candidateCount} candidates.`);
                } else {
                  setStatusMessage(`Manual curation run ready (${runId}). Provide manual picks JSON, then publish.`);
                }
              } else {
                setStatusMessage("Curation run triggered.");
              }
            })
          }
        >
          <Text style={ui.secondaryButtonText}>Run Curation Now</Text>
        </Pressable>
        <TextInput
          style={ui.input}
          value={latestRunId}
          onChangeText={setLatestRunId}
          autoCapitalize="none"
          placeholder="Run ID for publish"
          placeholderTextColor={palette.textMuted}
        />
        <Pressable
          style={[ui.primaryButton, latestRunId.trim().length === 0 ? styles.disabled : null]}
          disabled={latestRunId.trim().length === 0}
          onPress={() =>
            void run(async () => {
              const normalizedRunId = latestRunId.trim();
              const { picks } = adminService.validateManualPicksPayload(manualPicksPayload);
              const result = await adminService.publishCuration({
                runId: normalizedRunId,
                picks,
              });
              if (result.error) {
                throw new Error(result.error.detail ?? result.error.title);
              }
              setStatusMessage("Weekly picks published from manual picks payload.");
            })
          }
        >
          <Text style={ui.primaryButtonText}>Publish Weekly Picks</Text>
        </Pressable>
        <Text style={styles.subSectionTitle}>Manual Picks JSON</Text>
        <Text style={ui.bodyText} selectable>
          Provide exactly 5 picks with unique ranks 1-5. Each pick needs a reason, and either:
          {"\n"}- episodeId (title/subreddit can be derived), or{"\n"}- title + subreddit + reason.
        </Text>
        <TextInput
          style={[ui.input, styles.multilineInput]}
          value={manualPicksPayload}
          onChangeText={setManualPicksPayload}
          autoCapitalize="none"
          multiline
          textAlignVertical="top"
          placeholder="Manual picks JSON array"
          placeholderTextColor={palette.textMuted}
        />
        <Pressable
          style={ui.secondaryButton}
          onPress={() =>
            void run(async () => {
              const { picks } = adminService.validateManualPicksPayload(manualPicksPayload);
              setStatusMessage(`Manual picks payload valid. ${picks.length} picks ready for publish.`);
            })
          }
        >
          <Text style={ui.secondaryButtonText}>Validate Manual Picks JSON</Text>
        </Pressable>
        <Pressable
          style={ui.secondaryButton}
          onPress={() => {
            setManualPicksPayload(manualPickTemplate);
            setStatusMessage("Manual picks template restored.");
          }}
        >
          <Text style={ui.secondaryButtonText}>Reset Manual Picks Template</Text>
        </Pressable>
        <Pressable
          style={ui.secondaryButton}
          onPress={() =>
            void run(async () => {
              const result = await adminService.updateFeatureFlag({ key: OPERATIONS_FLAGS.hotStoriesEnabled, enabled: true });
              if (result.error) {
                throw new Error(result.error.detail ?? result.error.title);
              }
              setStatusMessage("Feature flag updated.");
            })
          }
        >
          <Text style={ui.secondaryButtonText}>Enable Hot Stories</Text>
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
          <Text style={ui.primaryButtonText}>Owner: Enable Kill Switch</Text>
        </Pressable>
      </View>

      <View style={styles.statusCard}>
        <Text style={ui.sectionTitle}>Status</Text>
        <Text style={ui.bodyText} selectable>
          {statusMessage}
        </Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    centered: {
      alignItems: "center",
      justifyContent: "center",
      padding: 24,
    },
    heroTitle: {
      color: palette.textPrimary,
      fontSize: 24,
      fontWeight: "700",
      marginBottom: 8,
      textAlign: "center",
    },
    statusCard: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    subSectionTitle: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
      marginBottom: 6,
      marginTop: 8,
    },
    optionList: {
      marginBottom: 8,
    },
    optionCard: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      marginBottom: 8,
      padding: 10,
    },
    optionCardSelected: {
      borderColor: palette.accent,
    },
    optionTitle: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
      marginBottom: 4,
    },
    optionMeta: {
      color: palette.textSecondary,
      fontSize: 12,
    },
    multilineInput: {
      minHeight: 220,
    },
    buttonDanger: {
      alignItems: "center",
      backgroundColor: palette.danger,
      borderRadius: 10,
      marginTop: 8,
      paddingVertical: 10,
    },
    disabled: {
      opacity: 0.45,
    },
    centerTitle: {
      color: palette.textPrimary,
      fontSize: 24,
      fontWeight: "700",
      marginBottom: 8,
      textAlign: "center",
    },
  });
