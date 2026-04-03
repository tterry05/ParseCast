import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState, type ComponentType, type Ref } from "react";
import {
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

import { runtimeConfig } from "@/src/config/runtime";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { CaptchaService, ProfileService, toUserFriendlyCaptchaErrorMessage } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";

const profileService = new ProfileService();
const logger = createClientLogger("account-auth");

type AuthMode = "signin" | "signup";
type AuthStep = "credentials" | "verify-email";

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

type ConfirmHcaptchaRef = {
  show: () => void;
  hide: (source?: unknown) => void;
};

interface ConfirmHcaptchaProps {
  siteKey: string;
  baseUrl: string;
  size: string;
  languageCode: string;
  useSafeAreaView: boolean;
  onMessage: (event: HCaptchaMessageEvent) => void;
}

type ConfirmHcaptchaComponent = ComponentType<ConfirmHcaptchaProps & { ref?: Ref<ConfirmHcaptchaRef> }>;

interface CaptchaServiceLike {
  isEnabled: () => boolean;
  validateConfig: () => { valid: boolean; message: string | null };
}

function createFallbackCaptchaService(): CaptchaServiceLike {
  return {
    isEnabled: () => false,
    validateConfig: () => ({ valid: true, message: null }),
  };
}

function createCaptchaServiceInstance(): CaptchaServiceLike {
  if (typeof CaptchaService !== "function") {
    logger.warn("auth.captcha.service.unavailable");
    return createFallbackCaptchaService();
  }

  return new CaptchaService();
}

interface PendingAuthRequest {
  mode: AuthMode;
  email: string;
  password: string;
  emailDomain: string;
}

interface PendingEmailVerificationState {
  email: string;
  userId: string;
  password: string;
}

const PENDING_EMAIL_VERIFICATION_FILE = "pending-email-verification.json";

interface PendingEmailVerificationPersisted {
  email: string;
  userId: string;
  password: string;
}

function resolveEmailDomain(email: string): string {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex <= 0 || atIndex === normalized.length - 1) {
    return "unknown";
  }

  return normalized.slice(atIndex + 1);
}

function inferFriendlyAuthError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Authentication failed. Please try again.";
  }

  const message = error.message.trim();
  const normalized = message.toLowerCase();
  if (normalized.includes("network") || normalized.includes("fetch") || normalized.includes("timed out")) {
    return "Network error while contacting auth. Check your connection and try again.";
  }
  if (normalized.includes("invalid login credentials")) {
    return "Invalid email or password. Double-check your credentials and retry.";
  }
  if (normalized.includes("email not confirmed")) {
    return "Check your inbox and confirm your email address before signing in.";
  }
  if (normalized.includes("user already registered")) {
    return "An account already exists for this email. Try Sign In instead.";
  }
  if (
    normalized.includes("captcha") ||
    normalized.includes("hcaptcha") ||
    normalized.includes("challenge") ||
    normalized.includes("verification")
  ) {
    return toUserFriendlyCaptchaErrorMessage(message);
  }

  return message.length > 0 ? message : "Authentication failed. Please try again.";
}

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const captchaService = useMemo(createCaptchaServiceInstance, []);
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const setUserSession = useUserStore((state) => state.setUserSession);
  const setAuthGuidance = useUserStore((state) => state.setAuthGuidance);
  const setLastSignOutReason = useUserStore((state) => state.setLastSignOutReason);
  const recordAuthFunnelEvent = useUserStore((state) => state.recordAuthFunnelEvent);
  const resetAudioState = useAudioStore((state) => state.resetAudioState);

  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authStep, setAuthStep] = useState<AuthStep>("credentials");
  const [verificationCode, setVerificationCode] = useState("");
  const [pendingVerification, setPendingVerification] = useState<PendingEmailVerificationState | null>(null);
  const [captchaPending, setCaptchaPending] = useState(false);
  const [captchaErrorMessage, setCaptchaErrorMessage] = useState<string | null>(null);
  const [pendingAuthRequest, setPendingAuthRequest] = useState<PendingAuthRequest | null>(null);

  const captchaRef = useRef<ConfirmHcaptchaRef | null>(null);

  const savePendingVerification = useCallback((value: PendingEmailVerificationState | null) => {
    try {
      const fileModule = require("expo-file-system") as typeof import("expo-file-system");
      const directory = new fileModule.Directory(fileModule.Paths.document, "parsecast");
      if (!directory.exists) {
        directory.create({ intermediates: true, idempotent: true });
      }
      const file = new fileModule.File(directory, PENDING_EMAIL_VERIFICATION_FILE);
      if (!value) {
        if (file.exists) {
          file.delete();
        }
        return;
      }
      file.create({ intermediates: true, overwrite: true });
      file.write(JSON.stringify(value));
    } catch (error) {
      logger.warn("auth.pending-verification.persist.failed", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    }
  }, []);

  const hydratePendingVerification = useCallback(async () => {
    try {
      const fileModule = require("expo-file-system") as typeof import("expo-file-system");
      const file = new fileModule.File(new fileModule.Directory(fileModule.Paths.document, "parsecast"), PENDING_EMAIL_VERIFICATION_FILE);
      if (!file.exists) {
        return;
      }
      const parsed = JSON.parse(await file.text()) as Partial<PendingEmailVerificationPersisted>;
      if (
        typeof parsed.email !== "string" ||
        parsed.email.trim().length === 0 ||
        typeof parsed.userId !== "string" ||
        parsed.userId.trim().length === 0 ||
        typeof parsed.password !== "string"
      ) {
        return;
      }
      const restoredState: PendingEmailVerificationState = {
        email: parsed.email.trim().toLowerCase(),
        userId: parsed.userId.trim(),
        password: parsed.password,
      };
      setPendingVerification(restoredState);
      setAuthEmail(restoredState.email);
      setAuthPassword(restoredState.password);
      setAuthStep("verify-email");
      setAuthMessage("Finish creating your account by entering the latest email code.");
    } catch (error) {
      logger.warn("auth.pending-verification.hydrate.failed", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    }
  }, []);

  const captchaConfig = captchaService.validateConfig();
  const captchaConfigured = captchaService.isEnabled();
  const ConfirmHcaptcha = useMemo<ConfirmHcaptchaComponent | null>(() => {
    if (!captchaConfigured) {
      return null;
    }

    try {
      const module = require("@hcaptcha/react-native-hcaptcha") as {
        default: ConfirmHcaptchaComponent;
      };
      return module.default;
    } catch (error) {
      logger.error("auth.captcha.module.load.failed", error, {
        hasSiteKey: runtimeConfig.hcaptchaSiteKey.length > 0,
      });
      return null;
    }
  }, [captchaConfigured]);
  const captchaEnabled = captchaConfigured && captchaConfig.valid && ConfirmHcaptcha !== null;

  const inferCaptchaTokenStatus = useCallback(
    (token: string | null): "missing" | "received" => {
      if (token && token.trim().length > 0) {
        return "received";
      }

      return "missing";
    },
    []
  );

  const executeAuth = useCallback(
    async (request: PendingAuthRequest, captchaToken?: string) => {
      const captchaTokenStatus = inferCaptchaTokenStatus(captchaToken ?? null);
      const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;

      logger.info("auth.request.start", {
        mode: request.mode,
        emailDomain: request.emailDomain,
        captchaConfigured,
        captchaTokenStatus,
        hasPassword: request.password.length > 0,
        isAnonymous,
      });
      if (captchaConfigured) {
        logger.info("auth.captcha.verify.request.start", {
          mode: request.mode,
          emailDomain: request.emailDomain,
          captchaTokenStatus,
        });
        logger.info("auth.captcha.verify.request.result", {
          mode: request.mode,
          emailDomain: request.emailDomain,
          result: captchaTokenStatus === "received" ? "token-attached" : "token-missing",
        });
      }

      setAuthLoading(true);
      setAuthMessage(null);
      try {
        if (request.mode === "signup") {
          const signUpResult = await profileService.signUpWithEmail(request.email, request.password, captchaToken);
          if (signUpResult.status === "verification_required") {
            const nextPendingVerification: PendingEmailVerificationState = {
              email: signUpResult.email,
              userId: signUpResult.userId,
              password: request.password,
            };
            setPendingVerification(nextPendingVerification);
            savePendingVerification(nextPendingVerification);
            setAuthStep("verify-email");
            setVerificationCode("");
            setAuthMessage(signUpResult.message);
            return;
          }

          const signedInProfile = signUpResult.profile;
          setPendingVerification(null);
          savePendingVerification(null);
          setAuthStep("credentials");
          setVerificationCode("");
          logger.info("auth.request.success", {
            mode: request.mode,
            emailDomain: request.emailDomain,
            userId: signedInProfile.id,
            planTier: signedInProfile.planTier,
            captchaTokenStatus,
          });
          setUserSession({
            userId: signedInProfile.id,
            isAnonymous: false,
            profile: signedInProfile,
          });
          setLastSignOutReason(null);
          setAuthGuidance(null);
          recordAuthFunnelEvent("auth_success");
          setAuthPassword("");
          setAuthMessage("Account created and signed in.");
          return;
        }

        const signedInProfile = await profileService.signInWithEmail(request.email, request.password, captchaToken);
        logger.info("auth.request.success", {
          mode: request.mode,
          emailDomain: request.emailDomain,
          userId: signedInProfile.id,
          planTier: signedInProfile.planTier,
          captchaTokenStatus,
        });
        setUserSession({
          userId: signedInProfile.id,
          isAnonymous: false,
          profile: signedInProfile,
        });
        setLastSignOutReason(null);
        setAuthGuidance(null);
        recordAuthFunnelEvent("auth_success");
        setAuthPassword("");
        setAuthMessage("Signed in successfully.");
      } catch (error) {
        const normalizedMessage = error instanceof Error ? error.message.trim().toLowerCase() : "";
        const captchaFailure =
          normalizedMessage.includes("captcha") ||
          normalizedMessage.includes("hcaptcha") ||
          normalizedMessage.includes("challenge");

        if (captchaFailure) {
          logger.error("auth.captcha.verify.request.failure", error, {
            mode: request.mode,
            emailDomain: request.emailDomain,
            captchaTokenStatus,
          });
        }
        logger.error("auth.request.failure", error, {
          mode: request.mode,
          emailDomain: request.emailDomain,
          captchaTokenStatus,
          captchaFailure,
        });
        recordAuthFunnelEvent("auth_failure");
        setAuthMessage(inferFriendlyAuthError(error));
      } finally {
        setAuthLoading(false);
      }
    },
    [
      inferCaptchaTokenStatus,
      isAnonymous,
      savePendingVerification,
      recordAuthFunnelEvent,
      setAuthGuidance,
      setLastSignOutReason,
      setUserSession,
    ]
  );

  const startCaptchaChallenge = useCallback((request: PendingAuthRequest): boolean => {
    if (!captchaEnabled) {
      const reason = !captchaConfigured
        ? "captcha-disabled"
        : !captchaConfig.valid
          ? "captcha-config-invalid"
          : "captcha-module-unavailable";
      logger.warn("auth.captcha.challenge.start.blocked", { mode: request.mode, reason });
      setCaptchaErrorMessage(captchaConfig.message ?? "Verification is temporarily unavailable. Please try again.");
      return false;
    }

    logger.info("auth.captcha.challenge.start", {
      mode: request.mode,
      emailDomain: request.emailDomain,
    });
    setCaptchaErrorMessage(null);
    setCaptchaPending(true);
    setPendingAuthRequest(request);
    captchaRef.current?.show();
    return true;
  }, [captchaConfig.message, captchaConfig.valid, captchaConfigured, captchaEnabled]);

  const handleCaptchaMessage = useCallback((event: HCaptchaMessageEvent) => {
    const payload = event.nativeEvent.data;
    const payloadTag =
      payload === "open" || payload === "challenge-expired" || payload === "cancel" || payload === "challenge-closed"
        ? payload
        : event.success
          ? "token-value"
          : "error-code";
    logger.debug("auth.captcha.message.received", {
      success: event.success,
      payloadTag,
      hasPendingAuthRequest: pendingAuthRequest !== null,
    });

    if (payload === "open") {
      logger.info("auth.captcha.challenge.opened", {
        hasPendingAuthRequest: pendingAuthRequest !== null,
      });
      return;
    }

    if (!pendingAuthRequest) {
      logger.warn("auth.captcha.message.ignored", {
        reason: "no-pending-auth-request",
        payloadTag,
      });
      return;
    }

    if (event.success) {
      const token = payload.trim();
      if (token.length === 0) {
        logger.warn("auth.captcha.token.invalid", {
          mode: pendingAuthRequest.mode,
          emailDomain: pendingAuthRequest.emailDomain,
          reason: "empty-token",
        });
        setCaptchaPending(false);
        setCaptchaErrorMessage("Verification finished, but we couldn't confirm it. Please try again.");
        event.reset();
        return;
      }

      captchaRef.current?.hide();
      event.markUsed?.();
      logger.info("auth.captcha.token.received", {
        mode: pendingAuthRequest.mode,
        emailDomain: pendingAuthRequest.emailDomain,
        tokenLength: token.length,
      });
      setCaptchaPending(false);
      setCaptchaErrorMessage(null);
      setPendingAuthRequest(null);
      void executeAuth(pendingAuthRequest, token);
      return;
    }

    if (payload === "challenge-expired") {
      event.reset();
    }
    captchaRef.current?.hide();
    logger.warn("auth.captcha.verify.request.failure", {
      mode: pendingAuthRequest.mode,
      emailDomain: pendingAuthRequest.emailDomain,
      code: payload,
    });
    setCaptchaPending(false);
    setPendingAuthRequest(null);
    setCaptchaErrorMessage(toUserFriendlyCaptchaErrorMessage(payload));
  }, [executeAuth, pendingAuthRequest]);

  useFocusEffect(
    useCallback(() => {
      recordAuthFunnelEvent("account_screen_opened");
    }, [recordAuthFunnelEvent])
  );

  useFocusEffect(
    useCallback(() => {
      void hydratePendingVerification();
    }, [hydratePendingVerification])
  );

  const handleAuth = async (mode: AuthMode) => {
    const trimmedEmail = authEmail.trim().toLowerCase();
    if (trimmedEmail.length === 0 || authPassword.length === 0) {
      setAuthMessage("Enter both email and password to continue.");
      return;
    }

    const request: PendingAuthRequest = {
      mode,
      email: trimmedEmail,
      password: authPassword,
      emailDomain: resolveEmailDomain(trimmedEmail),
    };

    if (captchaConfigured) {
      startCaptchaChallenge(request);
      return;
    }

    await executeAuth(request);
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    setAuthMessage(null);

    try {
      await profileService.signOut();
      const anonymousSession = await profileService.bootstrapSession();
      resetAudioState();
      setUserSession({
        userId: anonymousSession.profile.id,
        isAnonymous: anonymousSession.isAnonymous,
        profile: anonymousSession.profile,
      });
      setLastSignOutReason("manual");
      setAuthGuidance(null);
      setAuthPassword("");
      setAuthStep("credentials");
      setPendingVerification(null);
      setVerificationCode("");
      savePendingVerification(null);
      setAuthMessage("Signed out. You're now in anonymous mode.");
    } catch (error) {
      setAuthMessage(inferFriendlyAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyCode = async () => {
    const verification = pendingVerification;
    if (!verification) {
      setAuthMessage("Start by creating your account, then enter the verification code.");
      setAuthStep("credentials");
      return;
    }

    const trimmedCode = verificationCode.trim();
    if (trimmedCode.length < 4) {
      setAuthMessage("Enter the code sent to your email.");
      return;
    }

    setAuthLoading(true);
    setAuthMessage(null);
    try {
      const profile = await profileService.verifyEmailCode(verification.email, trimmedCode);
      setUserSession({
        userId: profile.id,
        isAnonymous: false,
        profile,
      });
      setLastSignOutReason(null);
      setAuthGuidance(null);
      recordAuthFunnelEvent("auth_success");
      setAuthPassword("");
      setVerificationCode("");
      setPendingVerification(null);
      savePendingVerification(null);
      setAuthStep("credentials");
      setAuthMessage("Email verified. You're now signed in.");
    } catch (error) {
      recordAuthFunnelEvent("auth_failure");
      setAuthMessage(inferFriendlyAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendCode = async () => {
    const verification = pendingVerification;
    if (!verification) {
      setAuthMessage("Create your account first, then request a new verification code.");
      setAuthStep("credentials");
      return;
    }

    setAuthLoading(true);
    setAuthMessage(null);
    try {
      await profileService.resendSignUpCode(verification.email);
      setAuthMessage("Verification code sent. Check your inbox and spam folder.");
    } catch (error) {
      setAuthMessage(inferFriendlyAuthError(error));
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xxxl }]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle}>Account</Text>
        <Text style={ui.heroSubtitle}>
          {isAnonymous
            ? "Sign in or create an account to sync your library and keep preferences across devices."
            : "You're signed in. Manage access here and return to Settings for playback preferences."}
        </Text>
      </View>

      <View style={ui.card}>
        {isAnonymous ? (
          <>
            {authStep === "credentials" ? (
              <>
                <Text style={ui.sectionTitle}>Sign In or Create Account</Text>
                <Text style={ui.bodyText}>Use your email and password to save stories, playlists, and voice preferences.</Text>
                <KeyboardAvoidingView
                  behavior={Platform.OS === "ios" ? "padding" : undefined}
                  keyboardVerticalOffset={insets.bottom + 88}
                >
                  <View>
                    <TextInput
                      style={ui.input}
                      value={authEmail}
                      onChangeText={setAuthEmail}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      placeholder="Email"
                      placeholderTextColor={palette.textMuted}
                      returnKeyType="next"
                    />
                    <TextInput
                      style={ui.input}
                      value={authPassword}
                      onChangeText={setAuthPassword}
                      secureTextEntry
                      autoCapitalize="none"
                      placeholder="Password"
                      placeholderTextColor={palette.textMuted}
                      returnKeyType="done"
                      onSubmitEditing={() => void handleAuth("signin")}
                    />
                    <View style={styles.authActionRow}>
                      <Pressable
                        style={[ui.primaryButton, styles.authButton]}
                        onPress={() => void handleAuth("signin")}
                        disabled={authLoading || captchaPending}
                      >
                        <Text style={ui.primaryButtonText}>{authLoading || captchaPending ? "Working…" : "Sign In"}</Text>
                      </Pressable>
                      <Pressable
                        style={[ui.secondaryButton, styles.authButton]}
                        onPress={() => void handleAuth("signup")}
                        disabled={authLoading || captchaPending}
                      >
                        <Text style={ui.secondaryButtonText}>Create Account</Text>
                      </Pressable>
                    </View>
                  </View>
                </KeyboardAvoidingView>
              </>
            ) : (
              <>
                <Text style={ui.sectionTitle}>Verify your email</Text>
                <Text style={ui.bodyText}>
                  Enter the code we sent to {pendingVerification?.email ?? authEmail.trim().toLowerCase()} to finish creating your account.
                </Text>
                <KeyboardAvoidingView
                  behavior={Platform.OS === "ios" ? "padding" : undefined}
                  keyboardVerticalOffset={insets.bottom + 88}
                >
                  <View>
                    <TextInput
                      style={ui.input}
                      value={verificationCode}
                      onChangeText={setVerificationCode}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="number-pad"
                      placeholder="Verification code"
                      placeholderTextColor={palette.textMuted}
                      returnKeyType="done"
                      onSubmitEditing={() => void handleVerifyCode()}
                    />
                    <View style={styles.authActionRow}>
                      <Pressable
                        style={[ui.primaryButton, styles.authButton]}
                        onPress={() => void handleVerifyCode()}
                        disabled={authLoading || captchaPending}
                      >
                        <Text style={ui.primaryButtonText}>{authLoading || captchaPending ? "Working…" : "Verify code"}</Text>
                      </Pressable>
                      <Pressable
                        style={[ui.secondaryButton, styles.authButton]}
                        onPress={() => void handleResendCode()}
                        disabled={authLoading || captchaPending}
                      >
                        <Text style={ui.secondaryButtonText}>Resend code</Text>
                      </Pressable>
                    </View>
                    <Pressable
                      style={[ui.secondaryButton, styles.backToCredentialsButton]}
                      onPress={() => {
                        setAuthStep("credentials");
                        setVerificationCode("");
                      }}
                      disabled={authLoading || captchaPending}
                    >
                      <Text style={ui.secondaryButtonText}>Back to sign in</Text>
                    </Pressable>
                  </View>
                </KeyboardAvoidingView>
              </>
            )}
          </>
        ) : (
          <>
            <Text style={ui.sectionTitle}>Signed In</Text>
            <Text style={ui.bodyText}>
              Your account is active{profile ? ` on the ${profile.planTier} plan` : ""}. You can sign out below.
            </Text>
            <Pressable style={ui.secondaryButton} onPress={() => void handleSignOut()} disabled={authLoading}>
              <Text style={ui.secondaryButtonText}>{authLoading ? "Signing out…" : "Sign Out"}</Text>
            </Pressable>
          </>
        )}
        {authMessage ? <Text style={styles.authMessage}>{authMessage}</Text> : null}
        {captchaErrorMessage ? <Text style={styles.authErrorMessage}>{captchaErrorMessage}</Text> : null}
      </View>

      {!isAnonymous && profile?.planTier !== "pro" ? (
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Membership</Text>
          <Text style={ui.bodyText}>Upgrade to Premium for ad-free playback, full Podcast Mode, and expanded generation access.</Text>
          <Pressable
            style={ui.primaryButton}
            onPress={() => {
              router.push("/(modals)/paywall" as never);
            }}
          >
            <Text style={ui.primaryButtonText}>Upgrade to Premium</Text>
          </Pressable>
        </View>
      ) : null}

      {captchaConfigured && ConfirmHcaptcha ? (
        <ConfirmHcaptcha
          ref={captchaRef}
          siteKey={runtimeConfig.hcaptchaSiteKey}
          baseUrl={runtimeConfig.hcaptchaBaseUrl || "https://hcaptcha.com"}
          size="invisible"
          languageCode="en"
          useSafeAreaView={false}
          onMessage={handleCaptchaMessage}
        />
      ) : null}
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    authActionRow: {
      columnGap: spacing.sm,
      flexDirection: "row",
      marginTop: spacing.xs,
    },
    authButton: {
      flex: 1,
      marginTop: 0,
      minHeight: 46,
    },
    backToCredentialsButton: {
      marginTop: spacing.sm,
      minHeight: 42,
    },
    authMessage: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
      marginTop: spacing.sm,
    },
    authErrorMessage: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
      marginTop: spacing.xs,
    },
  });
