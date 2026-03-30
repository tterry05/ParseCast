import ConfirmHcaptcha from "@hcaptcha/react-native-hcaptcha";
import { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { runtimeConfig } from "@/src/config/runtime";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import type { CaptchaVerificationResult } from "@/src/services";
import { colors, spacing } from "@/src/theme";

type HCaptchaSuccessEvent = {
  nativeEvent: {
    data: string;
  };
  success: true;
  markUsed?: () => void;
  reset: () => void;
};

type HCaptchaFailureEvent = {
  nativeEvent: {
    data: string;
  };
  success: false;
  reset: () => void;
};

type HCaptchaMessageEvent = HCaptchaSuccessEvent | HCaptchaFailureEvent;

interface BootstrapCaptchaGateProps {
  pending: boolean;
  errorMessage: string | null;
  onBeginChallenge: () => void;
  onVerified: (result: CaptchaVerificationResult) => void;
  onFailure: (message: string) => void;
}

function normalizeCaptchaErrorMessage(code: string): string {
  const trimmedCode = code.trim();
  if (trimmedCode.length === 0) {
    return "hCaptcha verification failed. Please try again.";
  }
  if (trimmedCode === "challenge-closed" || trimmedCode === "cancel") {
    return "Captcha was closed before verification. Please complete it to continue.";
  }
  if (trimmedCode === "challenge-expired") {
    return "Captcha expired. Please verify again.";
  }
  return `Captcha failed: ${trimmedCode}`;
}

export function BootstrapCaptchaGate({
  pending,
  errorMessage,
  onBeginChallenge,
  onVerified,
  onFailure,
}: BootstrapCaptchaGateProps) {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];
  const captchaRef = useRef<ConfirmHcaptcha | null>(null);

  const handleLaunch = () => {
    onBeginChallenge();
    captchaRef.current?.show();
  };

  const handleMessage = (event: HCaptchaMessageEvent) => {
    const payload = event.nativeEvent.data;
    if (payload === "open") {
      return;
    }

    if (event.success) {
      const token = payload.trim();
      if (token.length === 0) {
        onFailure("hCaptcha did not return a valid token. Please try again.");
        event.reset();
        return;
      }

      captchaRef.current?.hide();
      event.markUsed?.();
      onVerified({ token });
      return;
    }

    if (payload === "challenge-expired") {
      event.reset();
    }
    captchaRef.current?.hide();
    onFailure(normalizeCaptchaErrorMessage(payload));
  };

  return (
    <View style={[styles.overlay, { backgroundColor: palette.background }]} testID="bootstrap-captcha">
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>Verify you’re human</Text>
        <Text style={[styles.body, { color: palette.textSecondary }]}>
          Complete a quick captcha to continue. This runs once each time the app is fully reopened.
        </Text>
        {errorMessage ? <Text style={[styles.error, { color: palette.danger }]}>{errorMessage}</Text> : null}
        <Pressable
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: palette.accent }, pending ? styles.buttonDisabled : null]}
          disabled={pending}
          onPress={handleLaunch}
        >
          <Text style={styles.buttonLabel}>{pending ? "Waiting for challenge…" : "Start Captcha"}</Text>
        </Pressable>
      </View>
      <ConfirmHcaptcha
        ref={captchaRef}
        siteKey={runtimeConfig.hcaptchaSiteKey}
        baseUrl={runtimeConfig.hcaptchaBaseUrl || "https://hcaptcha.com"}
        size="invisible"
        languageCode="en"
        onMessage={handleMessage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    width: "100%",
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: "center",
  },
  error: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  button: {
    alignItems: "center",
    borderRadius: 9999,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: spacing.lg,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  buttonLabel: {
    color: "#000000",
    fontSize: 15,
    fontWeight: "700",
    textTransform: "uppercase",
  },
});
