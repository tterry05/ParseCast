import { Stack } from "expo-router";
import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { APP_DISPLAY_NAME, LEGAL_CONTACT_EMAIL, LEGAL_EFFECTIVE_DATE, SERVICE_REGION } from "@/src/features/trust";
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
            Effective date: {LEGAL_EFFECTIVE_DATE}. By using {APP_DISPLAY_NAME}, you agree to these terms.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Service summary</Text>
          <Text style={styles.bodyLine}>
            - {APP_DISPLAY_NAME} converts eligible Reddit content into narrated audio experiences for personal listening.
          </Text>
          <Text style={styles.bodyLine}>
            - Service behavior may vary by plan, feature flags, region, and runtime platform capabilities.
          </Text>
          <Text style={styles.bodyLine}>- Availability is not guaranteed and may change without prior notice.</Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Acceptable use</Text>
          <Text style={styles.bodyLine}>
            - Do not use the app to violate law, abuse systems, bypass limits, or infringe third-party rights.
          </Text>
          <Text style={styles.bodyLine}>
            - Do not attempt to reverse-engineer, disrupt, or access services, quotas, or accounts without authorization.
          </Text>
          <Text style={styles.bodyLine}>
            - You are responsible for ensuring submitted URLs and generated content usage meet applicable rights and platform rules.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Accounts, plans, and billing</Text>
          <Text style={styles.bodyLine}>- Some features require account sign-in and may require a paid plan.</Text>
          <Text style={styles.bodyLine}>- Purchases and subscription renewals are processed by platform billing providers.</Text>
          <Text style={styles.bodyLine}>
            - Trial terms, pricing, and cancellation behavior are governed by storefront and in-app purchase rules.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Generated content and caching</Text>
          <Text style={styles.bodyLine}>
            - Identical canonical URLs may resolve to cached episodes to improve reliability and efficiency.
          </Text>
          <Text style={styles.bodyLine}>
            - Voice or generation outputs can vary based on policy, entitlement, provider constraints, and safety controls.
          </Text>
          <Text style={styles.bodyLine}>
            - We may remove, block, or reprocess content to satisfy legal, security, moderation, or platform requirements.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Third-party services</Text>
          <Text style={styles.bodyLine}>
            - The app depends on third-party infrastructure and APIs, including Reddit, Supabase, Gemini, RevenueCat, and AdMob.
          </Text>
          <Text style={styles.bodyLine}>
            - We are not responsible for outages, policy changes, or content removals initiated by third-party platforms.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Disclaimers and liability</Text>
          <Text style={styles.bodyLine}>
            - The service is provided "as is" and "as available" without warranties of uninterrupted operation.
          </Text>
          <Text style={styles.bodyLine}>
            - To the maximum extent permitted by law, ParseCast is not liable for indirect, incidental, or consequential damages.
          </Text>
          <Text style={styles.bodyLine}>
            - Any aggregate liability is limited to amounts paid by you for the service during the 12 months before the claim.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Termination</Text>
          <Text style={styles.bodyLine}>
            - You may stop using the app at any time. We may suspend or terminate access for policy or legal violations.
          </Text>
          <Text style={styles.bodyLine}>
            - Provisions that reasonably should survive termination remain effective, including legal and payment obligations.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Governing law and contact</Text>
          <Text style={styles.bodyText}>
            These terms are governed by the laws of {SERVICE_REGION}, without regard to conflict-of-law principles. Questions or
            legal notices can be sent to {LEGAL_CONTACT_EMAIL}.
          </Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Updates to terms</Text>
          <Text style={styles.bodyText}>
            We may update these terms as the service evolves. Continued use after updated terms are posted constitutes acceptance
            of the revised terms.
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
