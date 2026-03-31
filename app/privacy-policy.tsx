import { Stack } from "expo-router";
import { useMemo } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PRIVACY_POLICY_URL } from "@/src/features/trust";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

export default function PrivacyPolicyScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  return (
    <>
      <Stack.Screen options={{ title: "Privacy Policy" }} />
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
          <Text style={ui.heroTitle}>Privacy Policy</Text>
          <Text style={ui.heroSubtitle}>
            ParseCast privacy policy now lives on the public website so it stays current for both app users and reviewers.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Web-hosted legal policy</Text>
          <Text style={styles.bodyText}>
            Open the official Privacy Policy on parsecast.app. This is the canonical location for legal and compliance review.
          </Text>
          <Pressable
            style={[ui.primaryButton, styles.primaryButtonSpacing]}
            onPress={() => {
              void Linking.openURL(PRIVACY_POLICY_URL);
            }}
          >
            <Text style={ui.primaryButtonText}>Open Privacy Policy Website</Text>
          </Pressable>
          <Text style={styles.urlText} selectable>
            {PRIVACY_POLICY_URL}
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
