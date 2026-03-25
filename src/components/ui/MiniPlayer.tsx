import React from "react";
import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import { useRouter } from "expo-router";
import { useAudioStore } from "@/src/store";
import { colors } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";
import { useColorScheme } from "@/src/hooks/useColorScheme";

export function MiniPlayer() {
  const router = useRouter();
  const theme = useColorScheme();
  const palette = colors[theme];
  
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const status = useAudioStore((state) => state.status);
  const isPlaying = status === "playing";

  if (!currentEpisode) return null;

  return (
    <Pressable 
      style={[styles.container, { backgroundColor: palette.surfaceElevated, borderTopColor: palette.border }]}
      onPress={() => router.push("/player")}
    >
      <View style={styles.progressBar}>
        {/* Progress bar would go here - for now just a line */}
        <View style={{ height: 2, backgroundColor: palette.accent, width: "30%" }} />
      </View>
      
      <View style={styles.content}>
        <Image 
          source={require("@/assets/images/icon.png")} 
          style={styles.artwork} 
        />
        
        <View style={styles.textContainer}>
          <Text style={[styles.title, { color: palette.textPrimary }]} numberOfLines={1}>
            {currentEpisode.title}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]} numberOfLines={1}>
            {currentEpisode.subreddit || "PostCast"}
          </Text>
        </View>

        <Pressable 
          style={styles.playButton}
          onPress={(e) => {
            e.stopPropagation();
            // Toggle play logic would go here
            console.log("Toggle Play");
          }}
        >
          <Text style={[styles.playIcon, { color: palette.textPrimary }]}>
            {isPlaying ? "⏸" : "▶"}
          </Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 64,
    width: "100%",
    borderTopWidth: 1,
    position: "absolute",
    bottom: 0, // Sits directly above the tab bar in the content view
    left: 0,
    right: 0,
    zIndex: 100,
  },
  progressBar: {
    height: 2,
    width: "100%",
    backgroundColor: "transparent",
  },
  content: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
  },
  artwork: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: "#333",
  },
  textContainer: {
    flex: 1,
    marginLeft: spacing.sm,
    justifyContent: "center",
  },
  title: {
    fontSize: 14,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 12,
  },
  playButton: {
    padding: spacing.sm,
  },
  playIcon: {
    fontSize: 20,
  },
});
