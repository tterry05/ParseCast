/**
 * Voice selector component for displaying available voices in multi-voice episodes.
 * Shows host and guest voices for podcast mode episodes.
 */

import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { Episode } from "@/src/types";
import { getAvailableVoicesFromEpisode, hasMultipleVoices, getVoiceRoleLabel } from "@/src/utils/episode-voices";
import type { AppPalette } from "@/src/theme";

interface VoiceSelectorProps {
  episode: Episode;
  palette: AppPalette;
}

function createStyles(palette: AppPalette) {
  return StyleSheet.create({
    container: {
      marginTop: 12,
      paddingHorizontal: 16,
    },
    label: {
      fontSize: 12,
      fontWeight: "600",
      color: palette.textSecondary,
      marginBottom: 6,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    voicesRow: {
      flexDirection: "row",
      gap: 12,
      flexWrap: "wrap",
    },
    voiceBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: palette.surfaceElevated,
      borderWidth: 1,
      borderColor: palette.accent,
    },
    voiceRole: {
      fontSize: 10,
      fontWeight: "500",
      color: palette.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.3,
    },
    voiceId: {
      fontSize: 13,
      fontWeight: "600",
      color: palette.textPrimary,
      marginTop: 2,
    },
  });
}

/**
 * Voice selector component for multi-voice episodes.
 * Shows available voices with their roles (host/guest/narrator).
 */
export function VoiceSelector({ episode, palette }: VoiceSelectorProps) {
  const styles = useMemo(() => createStyles(palette), [palette]);
  const availableVoices = useMemo(() => getAvailableVoicesFromEpisode(episode), [episode]);
  const showVoices = hasMultipleVoices(episode);

  if (!showVoices) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Voices</Text>
      <View style={styles.voicesRow}>
        {availableVoices.map((voice) => (
          <View key={`${voice.voiceId}-${voice.role}`} style={styles.voiceBadge}>
            <Text style={styles.voiceRole}>{getVoiceRoleLabel(voice.role)}</Text>
            <Text style={styles.voiceId}>{voice.voiceId}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
