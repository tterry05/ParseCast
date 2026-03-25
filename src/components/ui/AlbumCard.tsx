import React from "react";
import { View, Text, StyleSheet, Pressable, Image, Dimensions } from "react-native";
import { colors } from "@/src/theme/colors";
import { spacing } from "@/src/theme/spacing";
import { useColorScheme } from "@/src/hooks/useColorScheme";

interface AlbumCardProps {
  title: string;
  subtitle: string;
  imageUrl?: any;
  onPress: () => void;
  size?: number;
}

export function AlbumCard({ title, subtitle, imageUrl, onPress, size = 140 }: AlbumCardProps) {
  const theme = useColorScheme();
  const palette = colors[theme];

  return (
    <Pressable 
      style={[styles.container, { width: size }]}
      onPress={onPress}
    >
      <Image 
        source={imageUrl || require("@/assets/images/icon.png")} 
        style={[styles.artwork, { width: size, height: size }]} 
      />
      
      <Text style={[styles.title, { color: palette.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
      <Text style={[styles.subtitle, { color: palette.textSecondary }]} numberOfLines={2}>
        {subtitle}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    marginRight: spacing.md,
  },
  artwork: {
    borderRadius: 8,
    backgroundColor: "#333",
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 2,
  },
  subtitle: {
    fontSize: 12,
  },
});
