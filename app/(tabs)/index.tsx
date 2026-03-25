import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, FlatList, Dimensions } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useGenerateAudio } from "@/src/features/generation";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { AudioService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { normalizeRedditUrl } from "@/src/utils";
import { SectionHeader } from "@/src/components/ui/SectionHeader";
import { AlbumCard } from "@/src/components/ui/AlbumCard";
import { MiniPlayer } from "@/src/components/ui/MiniPlayer";

const audioService = new AudioService();
const SCREEN_WIDTH = Dimensions.get("window").width;

function sanitizeInput(value: string): string {
  return value.trim();
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [redditUrl, setRedditUrl] = useState("");
  const voicePreference = useUserStore((state) => state.voicePreference);
  const profile = useUserStore((state) => state.profile);
  const { loading, generate } = useGenerateAudio();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Mock data for UI demo
  const recentEpisodes = [
    { id: "1", title: "AITAH for...", subreddit: "r/AITAH", image: null },
    { id: "2", title: "TIFU by...", subreddit: "r/tifu", image: null },
    { id: "3", title: "Nosleep Story", subreddit: "r/nosleep", image: null },
  ];

  const handleGeneratePress = async () => {
    const trimmedUrl = sanitizeInput(redditUrl);
    if (trimmedUrl.length === 0) return;

    try {
      normalizeRedditUrl(trimmedUrl);
      setErrorMessage(null);
      await generate({
        redditUrl: trimmedUrl,
        voiceId: voicePreference,
        requestId: `mobile-${Date.now()}`,
      });
      router.push("/player");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Invalid URL");
    }
  };

  return (
    <View style={[ui.screen, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.greeting}>Good Morning</Text>
          <Image source={require("@/assets/images/icon.png")} style={styles.avatar} />
        </View>

        {/* Create Section */}
        <View style={styles.createSection}>
          <Text style={styles.createTitle}>Turn Reddit into Audio</Text>
          <View style={styles.inputContainer}>
            <TextInput
              placeholder="Paste Reddit URL..."
              placeholderTextColor={palette.textMuted}
              style={styles.input}
              value={redditUrl}
              onChangeText={setRedditUrl}
              autoCapitalize="none"
            />
            <Pressable 
              style={[styles.goButton, loading && { opacity: 0.5 }]} 
              onPress={() => void handleGeneratePress()}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#000" size="small" />
              ) : (
                <Text style={styles.goButtonText}>GO</Text>
              )}
            </Pressable>
          </View>
          {errorMessage && (
            <Text style={{ color: palette.danger, marginTop: 8, fontSize: 12 }}>{errorMessage}</Text>
          )}
        </View>

        {/* Recent Section */}
        <SectionHeader title="Recently Played" />
        <FlatList
          horizontal
          data={recentEpisodes}
          contentContainerStyle={{ paddingHorizontal: spacing.md }}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => (
            <AlbumCard
              title={item.title}
              subtitle={item.subreddit}
              onPress={() => console.log("Play recent")}
            />
          )}
          keyExtractor={(item) => item.id}
        />

        {/* Trending Section */}
        <SectionHeader title="Trending on r/nosleep" onPressMore={() => {}} />
        <FlatList
          horizontal
          data={[
            { id: "4", title: "The Stairs", subreddit: "r/nosleep" },
            { id: "5", title: "Night Shift", subreddit: "r/nosleep" },
          ]}
          contentContainerStyle={{ paddingHorizontal: spacing.md }}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => (
            <AlbumCard
              title={item.title}
              subtitle={item.subreddit}
              size={120}
              onPress={() => {}}
            />
          )}
          keyExtractor={(item) => item.id}
        />

      </ScrollView>

      {/* Mini Player */}
      <MiniPlayer />
    </View>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      marginBottom: spacing.sm,
    },
    greeting: {
      fontSize: 24,
      fontWeight: "800",
      color: palette.textPrimary,
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: palette.surfaceElevated,
    },
    createSection: {
      marginHorizontal: spacing.md,
      marginBottom: spacing.xl,
      padding: spacing.lg,
      backgroundColor: palette.surfaceElevated,
      borderRadius: 16,
    },
    createTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "700",
      marginBottom: spacing.md,
    },
    inputContainer: {
      flexDirection: "row",
      backgroundColor: palette.background,
      borderRadius: 12,
      padding: 4,
      alignItems: "center",
    },
    input: {
      flex: 1,
      paddingHorizontal: spacing.md,
      color: palette.textPrimary,
      height: 48,
    },
    goButton: {
      backgroundColor: palette.accent,
      borderRadius: 8,
      height: 40,
      width: 40,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 4,
    },
    goButtonText: {
      color: "#000",
      fontWeight: "800",
      fontSize: 12,
    },
  });
