import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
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

import { AlbumCard } from "@/src/components/ui/AlbumCard";
import { MiniPlayer } from "@/src/components/ui/MiniPlayer";
import { SectionHeader } from "@/src/components/ui/SectionHeader";
import { TrackRow } from "@/src/components/ui/TrackRow";
import { useGenerateAudio } from "@/src/features/generation";
import { useLibrary, useSaveToLibrary } from "@/src/features/library";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { AudioService, subredditIconService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, spacing, type AppPalette } from "@/src/theme";
import type { Episode } from "@/src/types";
import { normalizeRedditUrl } from "@/src/utils";

const audioService = new AudioService();

interface StoryCard {
  id: string;
  title: string;
  subtitle: string;
  subredditIconUrl: string;
  subreddit: string;
}

function sanitizeInput(value: string): string {
  return value.trim();
}

function truncateTitle(title: string): string {
  return title.length > 54 ? `${title.slice(0, 53).trimEnd()}…` : title;
}

function toDurationLabel(seconds: number | null): string {
  if (!seconds || seconds <= 0) {
    return "0m";
  }
  return `${Math.max(1, Math.round(seconds / 60))}m`;
}

function trimSubredditLabel(subreddit: string): string {
  if (!subreddit) {
    return "r/unknown";
  }
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [redditUrl, setRedditUrl] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hotStories, setHotStories] = useState<StoryCard[]>([]);
  const [isRefreshingStories, setIsRefreshingStories] = useState(false);

  const voicePreference = useUserStore((state) => state.voicePreference);
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);

  const { loading, problem, statusMessage, generate } = useGenerateAudio();
  const { episodes, loading: libraryLoading, refresh: refreshLibrary } = useLibrary();
  const { saveCurrentEpisode, isSaving, saveError } = useSaveToLibrary();

  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);

  const recentEpisodes = episodes.slice(0, 10);
  const featuredEpisodes = episodes.slice(0, 5);
  const activeErrorMessage = errorMessage ?? saveError ?? problem?.detail ?? null;

  const fetchHotStories = useCallback(async () => {
    setIsRefreshingStories(true);
    const result = await audioService.getHotStories();
    if (result.error) {
      setIsRefreshingStories(false);
      return;
    }

    const mapped = await Promise.all(
      result.data.picks.map(async (pick) => ({
        id: `${pick.rank}-${pick.title}`,
        title: truncateTitle(pick.title),
        subtitle: trimSubredditLabel(pick.subreddit),
        subreddit: trimSubredditLabel(pick.subreddit),
        subredditIconUrl: await subredditIconService.getIconUrl(pick.subreddit),
      }))
    );
    setHotStories(mapped);
    setIsRefreshingStories(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshLibrary();
      void fetchHotStories();
    }, [fetchHotStories, refreshLibrary])
  );

  const handleGeneratePress = useCallback(async () => {
    const trimmedUrl = sanitizeInput(redditUrl);
    if (trimmedUrl.length === 0) {
      setErrorMessage("Paste a Reddit link, /r/... path, or a post ID to continue.");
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
      setRedditUrl("");
      router.push("/player");
    }
  }, [generate, redditUrl, voicePreference]);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + 146,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Good {new Date().getHours() < 12 ? "Morning" : "Evening"}</Text>
            <Text style={styles.subGreeting}>
              {isAnonymous ? "Sign in to save playlists and favorites." : "Your stories are synced to your account."}
            </Text>
          </View>
          <View style={styles.avatar}>
            <Text style={styles.avatarLabel}>{profile?.role === "owner" ? "OW" : profile?.role === "admin" ? "AD" : "PC"}</Text>
          </View>
        </View>

        <View style={styles.createSection}>
          <Text style={styles.createTitle}>Turn Reddit into audio</Text>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.bottom + 92}>
            <View style={styles.inputContainer}>
              <TextInput
                placeholder="Reddit URL, /r/subreddit/s/id, or post ID"
                placeholderTextColor={palette.textMuted}
                style={styles.input}
                value={redditUrl}
                onChangeText={setRedditUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                blurOnSubmit={false}
                onSubmitEditing={() => void handleGeneratePress()}
              />
              <Pressable
                style={[styles.goButton, loading ? styles.goButtonDisabled : null]}
                onPress={() => void handleGeneratePress()}
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="#000000" size="small" /> : <Text style={styles.goButtonText}>Go</Text>}
              </Pressable>
            </View>
          </KeyboardAvoidingView>

          <Text style={styles.inputHint}>Works with full links, short `redd.it` links, `/r/.../s/...`, or just the post ID.</Text>

          <View style={styles.metaRow}>
            <Text style={styles.metaChip}>Voice {voicePreference}</Text>
            <Text style={styles.metaChip}>
              Quota {profile?.quota.usedToday ?? 0}/{profile?.quota.dailyLimit ?? 50}
            </Text>
          </View>

          {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
          {activeErrorMessage ? <Text style={styles.errorText}>{activeErrorMessage}</Text> : null}
        </View>

        {currentEpisode ? (
          <View style={styles.nowPlayingCard}>
            <View style={styles.nowPlayingTextWrap}>
              <Text style={styles.nowPlayingLabel}>Now Playing</Text>
              <Text style={styles.nowPlayingTitle} numberOfLines={1}>
                {truncateTitle(currentEpisode.title)}
              </Text>
            </View>
          <View style={styles.nowPlayingActions}>
            <Pressable style={styles.nowPlayingButton} onPress={() => router.push("/player")}>
              <Text style={styles.nowPlayingButtonText}>Open</Text>
            </Pressable>
            <Pressable
              style={[styles.nowPlayingButton, isSaving ? styles.nowPlayingButtonDisabled : null]}
              onPress={() => {
                if (isAnonymous) {
                  router.push("/settings");
                  return;
                }
                void saveCurrentEpisode(currentEpisode.id);
              }}
              disabled={isSaving}
            >
              <Text style={styles.nowPlayingButtonText}>{isAnonymous ? "Sign in" : isSaving ? "Saving…" : "Save"}</Text>
            </Pressable>
          </View>
          </View>
        ) : null}

        <SectionHeader title="Recently Saved" />
        <View style={styles.block}>
          {libraryLoading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator size="small" color={palette.accent} />
              <Text style={styles.blockHint}>Loading library…</Text>
            </View>
          ) : recentEpisodes.length === 0 ? (
            <Text style={styles.blockHint}>No saved stories yet.</Text>
          ) : (
            recentEpisodes.slice(0, 6).map((episode) => (
              <HomeTrackRow key={episode.id} episode={episode} onPlay={() => {
                setCurrentEpisode(episode);
                router.push("/player");
              }} />
            ))
          )}
        </View>

        <SectionHeader title="Featured from your library" />
        <ScrollView horizontal contentContainerStyle={styles.horizontalList} showsHorizontalScrollIndicator={false}>
          {featuredEpisodes.length === 0 ? (
            <Text style={styles.blockHint}>Generate and save an episode to build this section.</Text>
          ) : (
            featuredEpisodes.map((episode) => (
              <HomeAlbumCard
                key={episode.id}
                episode={episode}
                onPress={() => {
                  setCurrentEpisode(episode);
                  router.push("/player");
                }}
              />
            ))
          )}
        </ScrollView>

        <SectionHeader
          title="Hot Stories"
          onPressMore={() => {
            router.push("/hot-stories");
          }}
        />
        <ScrollView horizontal contentContainerStyle={styles.horizontalList} showsHorizontalScrollIndicator={false}>
          {isRefreshingStories ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator size="small" color={palette.accent} />
              <Text style={styles.blockHint}>Refreshing…</Text>
            </View>
          ) : hotStories.length === 0 ? (
            <Text style={styles.blockHint}>No weekly picks published yet.</Text>
          ) : (
            hotStories.map((story) => (
              <AlbumCard
                key={story.id}
                title={story.title}
                subtitle={story.subtitle}
                imageUrl={story.subredditIconUrl}
                size={128}
                onPress={() => router.push("/hot-stories")}
              />
            ))
          )}
        </ScrollView>
      </ScrollView>

      <MiniPlayer bottomInset={insets.bottom} />
    </View>
  );
}

interface HomeTrackRowProps {
  episode: Episode;
  onPlay: () => void;
}

function HomeTrackRow({ episode, onPlay }: HomeTrackRowProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void subredditIconService.getIconUrl(episode.subreddit).then((url) => {
        if (isMounted) {
          setIconUrl(url);
        }
      });
      return () => {
        isMounted = false;
      };
    }, [episode.subreddit])
  );

  return (
    <TrackRow
      title={truncateTitle(episode.title)}
      subtitle={trimSubredditLabel(episode.subreddit)}
      duration={toDurationLabel(episode.durationSeconds)}
      imageUrl={iconUrl}
      onPress={onPlay}
    />
  );
}

interface HomeAlbumCardProps {
  episode: Episode;
  onPress: () => void;
}

function HomeAlbumCard({ episode, onPress }: HomeAlbumCardProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void subredditIconService.getIconUrl(episode.subreddit).then((url) => {
        if (isMounted) {
          setIconUrl(url);
        }
      });
      return () => {
        isMounted = false;
      };
    }, [episode.subreddit])
  );

  return (
    <AlbumCard
      title={truncateTitle(episode.title)}
      subtitle={trimSubredditLabel(episode.subreddit)}
      imageUrl={iconUrl}
      onPress={onPress}
      size={136}
    />
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    screen: {
      backgroundColor: palette.background,
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: spacing.md,
    },
    header: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.md,
    },
    greeting: {
      color: palette.textPrimary,
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.6,
    },
    subGreeting: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
    avatar: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderRadius: 20,
      height: 40,
      justifyContent: "center",
      width: 40,
    },
    avatarLabel: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "800",
    },
    createSection: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 16,
      marginBottom: spacing.lg,
      padding: spacing.md,
    },
    createTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "700",
      marginBottom: spacing.sm,
    },
    inputContainer: {
      alignItems: "center",
      backgroundColor: palette.background,
      borderRadius: 12,
      flexDirection: "row",
      padding: spacing.xxs,
    },
    input: {
      color: palette.textPrimary,
      flex: 1,
      fontSize: 14,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    goButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      height: 40,
      justifyContent: "center",
      width: 52,
    },
    goButtonDisabled: {
      opacity: 0.55,
    },
    goButtonText: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    metaRow: {
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    metaChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    statusText: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: spacing.sm,
    },
    inputHint: {
      color: palette.textMuted,
      fontSize: 12,
      lineHeight: 18,
      marginTop: spacing.xs,
    },
    errorText: {
      color: palette.danger,
      fontSize: 12,
      marginTop: spacing.xs,
    },
    nowPlayingCard: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderRadius: 14,
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    nowPlayingTextWrap: {
      flex: 1,
      paddingRight: spacing.sm,
    },
    nowPlayingLabel: {
      color: palette.textMuted,
      fontSize: 11,
      fontWeight: "700",
      marginBottom: spacing.xxs,
      textTransform: "uppercase",
    },
    nowPlayingTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
    },
    nowPlayingActions: {
      flexDirection: "row",
      gap: spacing.xs,
    },
    nowPlayingButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      justifyContent: "center",
      minHeight: 36,
      minWidth: 62,
      paddingHorizontal: spacing.sm,
    },
    nowPlayingButtonDisabled: {
      opacity: 0.6,
    },
    nowPlayingButtonText: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    block: {
      backgroundColor: palette.surface,
      borderRadius: 12,
      marginBottom: spacing.sm,
      overflow: "hidden",
      paddingVertical: spacing.xs,
    },
    blockHint: {
      color: palette.textSecondary,
      fontSize: 14,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    horizontalList: {
      alignItems: "center",
      minHeight: 164,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    loadingBlock: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
  });
