import React from "react";
import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import { colors } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";
import { useColorScheme } from "@/src/hooks/useColorScheme";

interface TrackRowProps {
  title: string;
  subtitle: string;
  imageUrl?: string | undefined;
  duration?: string;
  onPress: () => void;
  isActive?: boolean;
  onPressMore?: () => void;
}

export function TrackRow({ title, subtitle, imageUrl, duration, onPress, isActive, onPressMore }: TrackRowProps) {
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
      android_ripple={{ color: palette.surfaceElevated }}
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
    height: 72,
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
    marginRight: spacing.sm,
  },
  moreButton: {
    padding: spacing.xs,
  },
});
