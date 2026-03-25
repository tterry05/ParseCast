import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useLibrary } from "@/src/features/library";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useAudioStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { TrackRow } from "@/src/components/ui/TrackRow";
import { MiniPlayer } from "@/src/components/ui/MiniPlayer";

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  
  const { loading, episodes, errorMessage, refresh, removeEpisode } = useLibrary();
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  
  const [interstitialError, setInterstitialError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  return (
    <View style={[ui.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Your Library</Text>
      </View>

      {loading && episodes.length === 0 ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={palette.accent} />
        </View>
      ) : (
        <FlatList
          data={episodes}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No saved stories yet.</Text>
              <Text style={styles.emptySubtext}>Generate a story to see it here.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TrackRow
              title={item.title}
              subtitle={`${item.subreddit}`}
              duration={`${item.durationSeconds ?? 0}s`}
              isActive={currentEpisode?.id === item.id}
              onPress={() => {
                setCurrentEpisode(item);
                router.push("/player");
              }}
            />
          )}
          keyExtractor={(item) => item.id}
        />
      )}

      <MiniPlayer />
    </View>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    header: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    headerTitle: {
      fontSize: 32,
      fontWeight: "800",
      color: palette.textPrimary,
    },
    centerContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
    },
    emptyContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 100,
    },
    emptyText: {
      fontSize: 18,
      fontWeight: "600",
      color: palette.textPrimary,
      marginBottom: 8,
    },
    emptySubtext: {
      fontSize: 14,
      color: palette.textSecondary,
    },
  });
