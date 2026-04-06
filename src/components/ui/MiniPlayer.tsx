import React, { useEffect, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";

import { usePlayer } from "@/src/features/player";
import { useColorScheme, useKeyboardVisible } from "@/src/hooks";
import { subredditIconService } from "@/src/services";
import { useAudioStore } from "@/src/store";
import { colors } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";

interface MiniPlayerProps {
  bottomInset: number;
}

const MINI_PLAYER_PLAY_ICON_SIZE = 20;
const MINI_PLAYER_TAB_BAR_OFFSET = Platform.select({
  ios: 49,
  default: 56,
});

export function MiniPlayer({ bottomInset }: MiniPlayerProps) {
  const router = useRouter();
  const theme = useColorScheme();
  const palette = colors[theme];
  const keyboardVisible = useKeyboardVisible();
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const { isPlaying, togglePlayback } = usePlayer();
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const overlayBottomOffset = (MINI_PLAYER_TAB_BAR_OFFSET ?? 49) + bottomInset;

  useEffect(() => {
    let isMounted = true;

    const loadIcon = async () => {
      let url: string | null = null;
      if (currentEpisode) {
        try {
          url = await subredditIconService.getIconUrl(currentEpisode.subreddit);
        } catch (error) {
          console.warn("[MiniPlayer] Failed to load artwork", error);
        }
      }
      
      if (isMounted) {
        setIconUrl(url);
        if (currentEpisode) {
          console.debug("[MiniPlayer] Updated artwork and position", {
            subreddit: currentEpisode.subreddit,
            hasCustomArtwork: Boolean(url),
            overlayBottomOffset,
          });
        }
      }
    };

    void loadIcon();

    return () => {
      isMounted = false;
    };
  }, [currentEpisode, overlayBottomOffset]);

  if (!currentEpisode || keyboardVisible) {
    return null;
  }

  const duration = progress.durationMillis > 0 ? progress.durationMillis : (currentEpisode.durationSeconds ?? 0) * 1000;
  const ratio = duration > 0 ? Math.min(1, progress.positionMillis / duration) : 0;

  return (
    <Pressable
      testID="mini-player-overlay"
      style={[
        styles.container,
        {
          backgroundColor: palette.surfaceElevated,
          borderTopColor: palette.border,
          bottom: overlayBottomOffset,
        },
      ]}
      onPress={() => router.push("/player")}
    >
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { backgroundColor: palette.accent, width: `${ratio * 100}%` }]} />
      </View>

      <View style={styles.content}>
        <Image source={iconUrl ? { uri: iconUrl } : require("@/assets/images/icon.png")} style={styles.artwork} />

        <View style={styles.textContainer}>
          <Text style={[styles.title, { color: palette.textPrimary }]} numberOfLines={1}>
            {currentEpisode.title}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]} numberOfLines={1}>
            {currentEpisode.subreddit.startsWith("r/") ? currentEpisode.subreddit : `r/${currentEpisode.subreddit}`}
          </Text>
        </View>

        <Pressable
          testID="mini-player-play-toggle"
          style={styles.playButton}
          onPress={(event) => {
            event.stopPropagation();
            void togglePlayback();
          }}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pause playback" : "Play playback"}
          hitSlop={8}
        >
          <SymbolView
            testID="mini-player-play-icon"
            name={isPlaying ? "pause.fill" : "play.fill"}
            size={MINI_PLAYER_PLAY_ICON_SIZE}
            tintColor={palette.textPrimary}
            style={!isPlaying ? styles.playIconOffset : undefined}
          />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    left: 0,
    position: "absolute",
    right: 0,
    zIndex: 30,
    boxShadow: "0px -2px 10px rgba(0,0,0,0.15)",
  },
  progressTrack: {
    backgroundColor: "rgba(255,255,255,0.08)",
    height: 2,
    width: "100%",
  },
  progressFill: {
    height: 2,
  },
  content: {
    alignItems: "center",
    flexDirection: "row",
    minHeight: 62,
    paddingHorizontal: spacing.sm,
  },
  artwork: {
    backgroundColor: "#333",
    borderRadius: 5,
    height: 40,
    width: 40,
  },
  textContainer: {
    flex: 1,
    justifyContent: "center",
    marginLeft: spacing.sm,
    marginRight: spacing.xs,
  },
  title: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 12,
  },
  playButton: {
    alignItems: "center",
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  playIconOffset: {
    marginLeft: 2,
  },
});
