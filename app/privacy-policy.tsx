import { Stack } from "expo-router";
import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { APP_DISPLAY_NAME, LEGAL_CONTACT_EMAIL, LEGAL_EFFECTIVE_DATE, SERVICE_REGION } from "@/src/features/trust";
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
            Effective date: {LEGAL_EFFECTIVE_DATE}. This policy explains what data {APP_DISPLAY_NAME} collects, why we collect it,
            and your choices.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>What we collect</Text>
          <Text style={styles.bodyLine}>- Account data (email, auth identifiers) when you sign in or create an account.</Text>
          <Text style={styles.bodyLine}>
            - App usage data (episode generation attempts, quota usage, playback and entitlement state) to operate the service.
          </Text>
          <Text style={styles.bodyLine}>- Content input data (Reddit URLs and resolved metadata) to generate narrated episodes.</Text>
          <Text style={styles.bodyLine}>
            - Device and diagnostics data needed for reliability, abuse prevention, and performance monitoring.
          </Text>
          <Text style={styles.bodyLine}>
            - Monetization signals (ad configuration and purchase entitlement status) when monetization features are enabled.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>How we use data</Text>
          <Text style={styles.bodyLine}>- Provide core app features, including cache-aware audio generation and playback.</Text>
          <Text style={styles.bodyLine}>- Enforce rate limits, anti-abuse controls, and account protections.</Text>
          <Text style={styles.bodyLine}>- Maintain reliability through logs, diagnostics, and operational monitoring.</Text>
          <Text style={styles.bodyLine}>- Support subscriptions, ad delivery controls, and plan-related access checks.</Text>
          <Text style={styles.bodyLine}>- Comply with legal requirements and investigate misuse.</Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Sharing and processors</Text>
          <Text style={styles.bodyLine}>- Supabase is used for database, auth, edge functions, and storage operations.</Text>
          <Text style={styles.bodyLine}>- Gemini APIs are used server-side for text rewrite and audio generation workflows.</Text>
          <Text style={styles.bodyLine}>- RevenueCat and AdMob may process purchase/ad signals where configured.</Text>
          <Text style={styles.bodyLine}>
            - We do not sell personal information. Data is shared only with processors needed to run the service.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Retention and security</Text>
          <Text style={styles.bodyLine}>- Stored records follow operational retention windows defined by backend policy.</Text>
          <Text style={styles.bodyLine}>- Cache entries are reused to reduce repeated processing of identical content.</Text>
          <Text style={styles.bodyLine}>
            - Access is protected with authentication, authorization policies, and server-side secret management.
          </Text>
          <Text style={styles.bodyLine}>- No service-role or model-provider secret is exposed in client code.</Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Your choices and rights</Text>
          <Text style={styles.bodyLine}>- You can sign out and continue in anonymous mode where supported.</Text>
          <Text style={styles.bodyLine}>- You can request account data export and deletion when those flows are available.</Text>
          <Text style={styles.bodyLine}>- You can contact us to request correction or removal of account-linked data.</Text>
          <Text style={styles.bodyLine}>
            - For legal/privacy requests, email {LEGAL_CONTACT_EMAIL}. Region of operation: {SERVICE_REGION}.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Children</Text>
          <Text style={styles.bodyText}>
            {APP_DISPLAY_NAME} is not directed to children under 13. If you believe a child provided personal data, contact{" "}
            {LEGAL_CONTACT_EMAIL} so we can investigate and remove the data where applicable.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Policy updates</Text>
          <Text style={styles.bodyText}>
            We may update this policy for product, legal, or security reasons. Material changes will be reflected by updating
            the effective date and publishing the revised policy in-app.
          </Text>
        </View>
      </ScrollView>
    </>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    bodyLine: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
      marginBottom: spacing.xs,
    },
    bodyText: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
    },
  });
