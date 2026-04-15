import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { usePlayer } from "@/src/features/player";
import { useColorScheme, useKeyboardVisible } from "@/src/hooks";
import { subredditIconService } from "@/src/services";
import { useAudioStore } from "@/src/store";
import { SafeSymbolIcon } from "@/src/components/ui/SafeSymbolIcon";
import { colors } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";

type MiniPlayerPlacement = "overlay" | "accessory";

interface MiniPlayerProps {
  bottomOffset?: number;
  placement?: MiniPlayerPlacement;
}

const MINI_PLAYER_PLAY_ICON_SIZE = 20;

function MiniPlayerComponent({ bottomOffset, placement = "overlay" }: MiniPlayerProps) {
  const router = useRouter();
  const theme = useColorScheme();
  const palette = colors[theme];
  const keyboardVisible = useKeyboardVisible();
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const playbackStatus = useAudioStore((state) => state.status);
  const { isPlaying, loading, togglePlayback } = usePlayer();
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const isOverlayPlacement = placement === "overlay";
  const normalizedBottomOffset =
    typeof bottomOffset === "number" && Number.isFinite(bottomOffset) ? Math.max(0, bottomOffset) : 0;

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
          console.debug("[MiniPlayer] Updated artwork", {
            subreddit: currentEpisode.subreddit,
            hasCustomArtwork: Boolean(url),
            placement,
            bottomOffset: isOverlayPlacement ? normalizedBottomOffset : undefined,
          });
        }
      }
    };

    void loadIcon();

    return () => {
      isMounted = false;
    };
  }, [currentEpisode, isOverlayPlacement, normalizedBottomOffset, placement]);

  if (!currentEpisode || keyboardVisible) {
    return null;
  }

  const duration = progress.durationMillis > 0 ? progress.durationMillis : (currentEpisode.durationSeconds ?? 0) * 1000;
  const ratio = duration > 0 ? Math.min(1, progress.positionMillis / duration) : 0;
  const isPlaybackLoading = loading || playbackStatus === "loading";
  const playbackAccessibilityLabel = isPlaybackLoading
    ? "Audio is loading"
    : isPlaying
      ? "Pause playback"
      : playbackStatus === "error"
        ? "Retry playback"
        : "Play playback";

  return (
    <Pressable
      testID="mini-player"
      style={[
        styles.container,
        isOverlayPlacement ? styles.overlay : styles.accessory,
        {
          backgroundColor: palette.surfaceElevated,
          borderTopColor: palette.border,
          ...(isOverlayPlacement ? { bottom: normalizedBottomOffset } : null),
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
          accessibilityLabel={playbackAccessibilityLabel}
          hitSlop={8}
        >
          {isPlaybackLoading ? (
            <ActivityIndicator testID="mini-player-play-loading" size="small" color={palette.textPrimary} />
          ) : (
            <SafeSymbolIcon
              testID="mini-player-play-icon"
              name={isPlaying ? "pause.fill" : "play.fill"}
              size={MINI_PLAYER_PLAY_ICON_SIZE}
              tintColor={palette.textPrimary}
              style={!isPlaying ? styles.playIconOffset : undefined}
            />
          )}
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    left: 0,
    right: 0,
    width: "100%",
    zIndex: 30,
    boxShadow: "0px -2px 10px rgba(0,0,0,0.15)",
  },
  overlay: {
    position: "absolute",
  },
  accessory: {
    position: "relative",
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

export const MiniPlayer = React.memo(MiniPlayerComponent);
