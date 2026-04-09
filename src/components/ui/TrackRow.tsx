import React from "react";
import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";
import { useColorScheme } from "@/src/hooks/useColorScheme";

interface TrackRowProps {
  title: string;
  subtitle: string;
  imageUrl?: string | undefined;
  duration?: string;
  onPress: () => void;
  onLongPress?: () => void;
  isActive?: boolean;
  onPressMore?: () => void;
  rowHitSlop?: number;
  playButtonHitSlop?: number;
  playButtonSize?: number;
  playIconSize?: number;
  compact?: boolean;
}

export function TrackRow({
  title,
  subtitle,
  imageUrl,
  duration,
  onPress,
  onLongPress,
  isActive,
  onPressMore,
  rowHitSlop = 8,
  playButtonHitSlop = 10,
  playButtonSize = 44,
  playIconSize = 22,
  compact = false,
}: TrackRowProps) {
  const theme = useColorScheme();
  const palette = colors[theme];
  const imageSource = imageUrl ? { uri: imageUrl } : require("@/assets/images/icon.png");

  return (
    <Pressable 
      style={[
        styles.container, 
        isActive && { backgroundColor: palette.surfaceElevated }
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={{ color: palette.surfaceElevated }}
      hitSlop={rowHitSlop}
    >
      <Image 
        source={imageSource} 
        style={styles.artwork} 
      />
      
      <View style={styles.content}>
        <Text 
          style={[
            styles.title, 
            { color: isActive ? palette.accent : palette.textPrimary }
          ]} 
          numberOfLines={1}
        >
          {title}
        </Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>

      {duration && (
        <Text style={[styles.duration, { color: palette.textMuted }]}>
          {duration}
        </Text>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Play ${title}`}
        style={[
          styles.playButton,
          {
            width: playButtonSize,
            height: playButtonSize,
            borderRadius: playButtonSize / 2,
            backgroundColor: palette.surfaceElevated,
          },
        ]}
        onPress={onPress}
        hitSlop={playButtonHitSlop}
      >
        <Ionicons name="play" size={playIconSize} color={isActive ? palette.accent : palette.textPrimary} style={styles.playIcon} />
      </Pressable>
      
      {onPressMore ? (
        <Pressable style={styles.moreButton} onPress={onPressMore} hitSlop={8}>
          <Text style={{ color: palette.textMuted, fontSize: 18 }}>⋮</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 80,
  },
  artwork: {
    width: 48,
    height: 48,
    borderRadius: 4,
    backgroundColor: "#333",
  },
  content: {
    flex: 1,
    marginLeft: spacing.md,
    justifyContent: "center",
  },
  title: {
    fontSize: 16,
    fontWeight: "500",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
  },
  duration: {
    fontSize: 12,
    marginRight: spacing.xs,
  },
  playButton: {
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.xs,
  },
  playIcon: {
    marginLeft: 2,
  },
  moreButton: {
    padding: spacing.xs,
  },
});
