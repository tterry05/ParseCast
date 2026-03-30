import type { PropsWithChildren } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { BootstrapCaptchaGate } from "@/src/features/bootstrap/components/BootstrapCaptchaGate";
import { useCaptchaGate } from "@/src/features/bootstrap/hooks/useCaptchaGate";
import { useBootstrap } from "@/src/features/bootstrap/hooks/useBootstrap";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useUserStore } from "@/src/store";
import { colors, spacing } from "@/src/theme";

interface BootstrapGateProps extends PropsWithChildren {
}

export function BootstrapGate({ children }: BootstrapGateProps) {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];
  const { isLoading, errorMessage, captchaEnabled, bootstrapWithCaptcha } = useBootstrap();
  const captchaGate = useCaptchaGate();
  const featureFlags = useUserStore((state) => state.featureFlags);
  const authGuidance = useUserStore((state) => state.authDiagnostics.authGuidance);
  const lastSignOutReason = useUserStore((state) => state.authDiagnostics.lastSignOutReason);
  const refreshDiagnostics = useUserStore((state) => state.authDiagnostics.refresh);
  const sessionDiagnosticsEnabled = featureFlags.gr07Enabled || __DEV__;
  const showSessionGuidance = sessionDiagnosticsEnabled && authGuidance && authGuidance.length > 0;
  const showCaptchaGate = captchaEnabled && captchaGate.enabled && !captchaGate.completed;

  return (
    <View style={styles.container}>
      {children}
      {showCaptchaGate ? (
        <BootstrapCaptchaGate
          pending={captchaGate.pending}
          errorMessage={captchaGate.errorMessage}
          onBeginChallenge={() => {
            captchaGate.clearError();
            captchaGate.startChallenge();
          }}
          onFailure={captchaGate.handleFailure}
          onVerified={(result) => {
            captchaGate.handleVerify(result);
            bootstrapWithCaptcha(result.token);
          }}
        />
      ) : null}
      {isLoading && !showCaptchaGate ? (
        <View style={[styles.overlay, { backgroundColor: palette.background }]} testID="bootstrap-loading">
          <View style={[styles.loadingCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={[styles.loadingTitle, { color: palette.textPrimary }]}>Warming up ParseCast</Text>
            <Text style={[styles.message, { color: palette.textSecondary }]}>
              Syncing profile, quota, and personalized defaults.
            </Text>
          </View>
        </View>
      ) : null}
      {!isLoading && errorMessage ? (
        <View style={[styles.overlay, { backgroundColor: palette.background }]} testID="bootstrap-error">
          <View style={[styles.errorCard, { backgroundColor: palette.surface, borderColor: palette.danger }]}>
            <Text style={[styles.errorTitle, { color: palette.danger }]}>Unable to initialize app</Text>
            <Text style={[styles.message, { color: palette.textSecondary }]}>{errorMessage}</Text>
            {showSessionGuidance ? (
              <View style={[styles.sessionCard, { borderColor: palette.border, backgroundColor: palette.accentMuted }]}>
                <Text style={[styles.sessionCardTitle, { color: palette.textPrimary }]}>Session repair diagnostics</Text>
                <Text style={[styles.sessionCardBody, { color: palette.textSecondary }]}>Guidance: {authGuidance}</Text>
                <Text style={[styles.sessionCardBody, { color: palette.textSecondary }]}>
                  Refresh attempts: {refreshDiagnostics.attempts} • failures: {refreshDiagnostics.failures}
                </Text>
                {lastSignOutReason ? (
                  <Text style={[styles.sessionCardBody, { color: palette.textSecondary }]}>
                    Last sign-out reason: {lastSignOutReason}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Text style={[styles.guidanceText, { color: palette.textSecondary }]}>
              Check your Supabase env vars and relaunch the app.
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  loadingCard: {
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1,
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    width: "100%",
  },
  loadingTitle: {
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  errorCard: {
    borderRadius: 20,
    borderWidth: 1,
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    width: "100%",
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  message: {
    fontSize: 17,
    lineHeight: 24,
    textAlign: "center",
  },
  guidanceText: {
    fontSize: 14,
    textAlign: "center",
    textTransform: "uppercase",
  },
  sessionCard: {
    borderRadius: 14,
    borderWidth: 1,
    gap: spacing.xxs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sessionCardTitle: {
    fontSize: 14,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  sessionCardBody: {
    fontSize: 13,
    lineHeight: 18,
  },
});
