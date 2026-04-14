import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { normalizeReportIssueSource, reportIssueService } from "@/src/services";
import { useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("report-issue-modal");

function resolveFirstQueryValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

export default function ReportIssueModalScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);

  const params = useLocalSearchParams<{ source?: string | string[] }>();
  const source = normalizeReportIssueSource(resolveFirstQueryValue(params.source));

  const [issueDetails, setIssueDetails] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    logger.info("report-issue.modal.opened", {
      source,
      isAnonymous,
      hasUserId: Boolean(userId),
    });
  }, [isAnonymous, source, userId]);

  const canSubmit = issueDetails.trim().length >= 10 && !submitting;

  const handleIssueDetailsChange = useCallback((nextValue: string) => {
    setIssueDetails(nextValue);
    setErrorMessage(null);
    setSuccessMessage(null);
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    logger.info("report-issue.modal.submit.requested", {
      source,
      isAnonymous,
      hasUserId: Boolean(userId),
      issueLength: issueDetails.trim().length,
    });

    try {
      const appVersion = Constants.expoConfig?.version || "unknown";
      const buildNumber = Constants.expoConfig?.plugins?.find(
        (p: any) => typeof p === "object" && p?.[0] === "expo-build-properties"
      )?.[1]?.["android"]?.["versionCode"] || "unknown";

      const debugMetadata = {
        route: "report-issue-modal",
        platform: Platform.OS,
        appVersion,
        buildNumber,
        timestamp: new Date().toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };

      const issue = await reportIssueService.submitIssue({
        issueDetails,
        source,
        userId,
        isAnonymous,
        metadata: debugMetadata,
      });
      setIssueDetails("");
      setSuccessMessage("Thanks — your issue has been submitted.");
      logger.info("report-issue.modal.submit.success", {
        source,
        issueId: issue.issueId,
        createdAt: issue.createdAt,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't submit your issue right now. Please try again.";
      setErrorMessage(message);
      logger.info("report-issue.modal.submit.failure", {
        source,
        error,
      });
    } finally {
      setSubmitting(false);
    }
  }, [isAnonymous, issueDetails, source, submitting, userId]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false, presentation: "modal" }} />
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
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close report issue modal"
            style={styles.closeButton}
            onPress={() => {
              router.back();
            }}
          >
            <Text style={styles.closeButtonText}>✕</Text>
          </Pressable>
        </View>

        <View style={ui.heroCard}>
          <Text style={ui.heroTitle}>Report an Issue</Text>
          <Text style={ui.heroSubtitle}>Tell us what happened. We log every report for the admin dashboard triage queue.</Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.bodyText}>Describe what you were trying to do, what happened, and any errors you saw.</Text>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <TextInput
              accessibilityLabel="Issue details"
              style={[ui.input, styles.issueInput]}
              multiline
              textAlignVertical="top"
              placeholder="Example: Generation failed after retrying a Reddit URL in Home."
              placeholderTextColor={palette.textMuted}
              value={issueDetails}
              onChangeText={handleIssueDetailsChange}
              maxLength={4000}
              editable={!submitting}
            />
          </KeyboardAvoidingView>
          <Text style={styles.characterHint}>{issueDetails.trim().length}/4000 characters</Text>

          {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
          {successMessage ? <Text style={styles.successText}>{successMessage}</Text> : null}

          <Pressable
            accessibilityRole="button"
            style={[ui.primaryButton, !canSubmit ? styles.buttonDisabled : null]}
            disabled={!canSubmit}
            onPress={() => {
              void handleSubmit();
            }}
          >
            {submitting ? <ActivityIndicator size="small" color="#000000" /> : <Text style={ui.primaryButtonText}>Submit Issue</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={ui.secondaryButton}
            disabled={submitting}
            onPress={() => {
              router.back();
            }}
          >
            <Text style={ui.secondaryButtonText}>Cancel</Text>
          </Pressable>
        </View>
      </ScrollView>
    </>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    headerRow: {
      alignItems: "flex-end",
      marginBottom: spacing.xs,
    },
    closeButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      height: 32,
      justifyContent: "center",
      width: 32,
    },
    closeButtonText: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
      lineHeight: 16,
    },
    issueInput: {
      minHeight: 180,
      marginBottom: spacing.xs,
      paddingTop: spacing.sm,
    },
    characterHint: {
      color: palette.textMuted,
      fontSize: 12,
      marginBottom: spacing.sm,
      textAlign: "right",
    },
    errorText: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: spacing.sm,
    },
    successText: {
      color: palette.accent,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: spacing.sm,
    },
    buttonDisabled: {
      opacity: 0.6,
    },
  });
