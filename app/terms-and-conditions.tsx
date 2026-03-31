import { Stack } from "expo-router";
import { useMemo } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TERMS_AND_CONDITIONS_URL } from "@/src/features/trust";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

export default function TermsAndConditionsScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  return (
    <>
      <Stack.Screen options={{ title: "Terms & Conditions" }} />
      <ScrollView
        style={ui.screen}
        contentContainerStyle={[
          ui.contentContainer,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + spacing.xxxl,
          },
        ]}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={ui.heroCard}>
          <Text style={ui.heroTitle}>Terms & Conditions</Text>
          <Text style={ui.heroSubtitle}>
            ParseCast terms are hosted on the public website so legal language remains consistent across app and web.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Web-hosted legal terms</Text>
          <Text style={styles.bodyText}>
            Open the canonical Terms & Conditions page on parsecast.app for the latest policy text.
          </Text>
          <Pressable
            style={[ui.primaryButton, styles.primaryButtonSpacing]}
            onPress={() => {
              void Linking.openURL(TERMS_AND_CONDITIONS_URL);
            }}
          >
            <Text style={ui.primaryButtonText}>Open Terms Website</Text>
          </Pressable>
          <Text style={styles.urlText} selectable>
            {TERMS_AND_CONDITIONS_URL}
          </Text>
        </View>
      </ScrollView>
    </>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    bodyText: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
    },
    primaryButtonSpacing: {
      marginTop: spacing.md,
    },
    urlText: {
      color: palette.textMuted,
      fontSize: 13,
      lineHeight: 18,
      marginTop: spacing.sm,
    },
  });
