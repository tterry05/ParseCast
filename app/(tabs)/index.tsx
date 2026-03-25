import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { useGenerateAudio } from "@/src/features/generation";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { AudioService } from "@/src/services";
import { useUserStore } from "@/src/store";
import { colors, createAppUiStyles, type AppPalette } from "@/src/theme";
import { normalizeRedditUrl } from "@/src/utils";

const audioService = new AudioService();

export default function GenerateScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [redditUrl, setRedditUrl] = useState("");
  const voicePreference = useUserStore((state) => state.voicePreference);
  const profile = useUserStore((state) => state.profile);
  const setProfile = useUserStore((state) => state.setProfile);
  const { loading, problem, statusMessage, generate } = useGenerateAudio();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Array<{ redditUrl: string; title: string; subreddit: string }>>([]);

  const handleGeneratePress = async () => {
    const trimmedUrl = redditUrl.trim();

    if (trimmedUrl.length === 0) {
      setErrorMessage("Paste a Reddit post URL before generating.");
      return;
    }

    try {
      normalizeRedditUrl(trimmedUrl);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Invalid Reddit URL.");
      return;
    }

    setErrorMessage(null);
    const success = await generate({
      redditUrl: trimmedUrl,
      voiceId: voicePreference,
      requestId: `mobile-${Date.now()}`,
    });
    if (success) {
      router.push("/player");
    }
  };

  const handleResolveInput = async () => {
    const trimmed = redditUrl.trim();
    if (trimmed.length === 0) {
      setErrorMessage("Enter a URL or title query.");
      return;
    }

    try {
      normalizeRedditUrl(trimmed);
      setErrorMessage("Input is a valid Reddit URL.");
      setSearchResults([]);
      return;
    } catch {
      const result = await audioService.searchStory({ query: trimmed });
      if (result.error) {
        setErrorMessage(result.error.detail ?? result.error.title);
        return;
      }
      setSearchResults(result.data.candidates);
      setErrorMessage(
        result.data.candidates.length
          ? "Select a resolved story to autofill URL."
          : "No matching stories found. Try a different query."
      );
    }
  };

  const refreshQuota = async () => {
    if (!profile) {
      return;
    }
    const result = await audioService.getUsageQuota();
    if (result.error) {
      setErrorMessage(result.error.detail ?? result.error.title);
      return;
    }
    setProfile({
      ...profile,
      dailyCount: result.data.usedToday,
      dailyLimit: result.data.dailyLimit,
      lastResetAt: result.data.resetAt,
      quota: {
        usedToday: result.data.usedToday,
        dailyLimit: result.data.dailyLimit,
        remaining: result.data.remaining,
        resetAt: result.data.resetAt,
      },
    });
  };

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.contentContainer}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle} selectable>
          PostCast Generator
        </Text>
        <Text style={ui.heroSubtitle}>
          Paste a Reddit post URL to create an AI-narrated podcast episode.
        </Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Reddit Post URL</Text>
        <TextInput
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://www.reddit.com/r/.../comments/..."
          placeholderTextColor={palette.textMuted}
          style={ui.input}
          value={redditUrl}
          onChangeText={setRedditUrl}
        />
        <Pressable
          accessibilityRole="button"
          disabled={loading}
          onPress={() => void handleGeneratePress()}
          style={({ pressed }) => [ui.primaryButton, pressed ? styles.ctaButtonPressed : null]}
        >
          <Text style={ui.primaryButtonText}>{loading ? "Generating..." : "Generate Episode"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void handleResolveInput()} style={ui.secondaryButton}>
          <Text style={ui.secondaryButtonText}>Resolve URL / Title</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void refreshQuota()} style={ui.secondaryButton}>
          <Text style={ui.secondaryButtonText}>Refresh Quota</Text>
        </Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Request Status</Text>
        <Text style={ui.bodyText} selectable>
          {statusMessage}
        </Text>
        {profile ? (
          <Text style={ui.bodyText} selectable>
            Quota: {profile.quota.usedToday}/{profile.quota.dailyLimit} used, {profile.quota.remaining} remaining
          </Text>
        ) : null}
      </View>

      {searchResults.length ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Resolved Candidates</Text>
          {searchResults.map((candidate) => (
            <Pressable
              key={candidate.redditUrl}
              style={styles.resultRow}
              onPress={() => {
                setRedditUrl(candidate.redditUrl);
                setSearchResults([]);
              }}
            >
              <Text style={styles.resultTitle}>{candidate.title}</Text>
              <Text style={styles.resultMeta}>{candidate.subreddit}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={ui.placeholderCard}>
        <View style={ui.placeholderHeader}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.placeholderTitle}>Generation State</Text>
        </View>
        <Text style={ui.bodyText}>
          During generation this section reflects cache check, Reddit fetch, Gemini audio, and upload states.
        </Text>
      </View>

      <View style={ui.errorCard}>
        <Text style={ui.sectionTitle}>Generation Errors</Text>
        <Text style={ui.errorText} selectable>
          {errorMessage ?? problem?.detail ?? "No active errors."}
        </Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    ctaButtonPressed: {
      opacity: 0.85,
    },
    resultRow: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      marginBottom: 10,
      paddingBottom: 10,
    },
    resultTitle: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "600",
      marginBottom: 2,
    },
    resultMeta: {
      color: palette.textSecondary,
      fontSize: 12,
    },
  });
