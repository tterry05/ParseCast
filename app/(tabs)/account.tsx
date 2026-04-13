import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useReducer, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ACCOUNT_DELETE_URL } from "@/src/features/trust/constants";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { ProfileService, resolvePremiumAccountSummary } from "@/src/services";
import { getRecurringSubscriptionDisclosure, getSubscriptionManageLabel } from "@/src/services/monetization/revenuecat.service";
import { SIGNUP_BONUS_GENERATIONS } from "@/src/services/monetization/trial";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import type { EntitlementStatus, Entitlements, PremiumAccountSummary, UserProfile } from "@/src/types";
import { createClientLogger } from "@/src/utils/client-logger";

const profileService = new ProfileService();
const logger = createClientLogger("account-auth");
const ACCOUNT_PAYWALL_ROUTE = "/(modals)/paywall";
const APPLE_SUBSCRIPTION_MANAGE_URL = "https://apps.apple.com/account/subscriptions";
const GOOGLE_SUBSCRIPTION_MANAGE_URL = "https://play.google.com/store/account/subscriptions";
const SIGNUP_BONUS_MESSAGE = `Create an account to get ${SIGNUP_BONUS_GENERATIONS} extra generations and keep your library synced.`;
const PREMIUM_EXPIRY_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "numeric",
};

type AuthMode = "signin" | "signup";
type AuthStep = "credentials" | "verify-email";

interface PremiumExpirationMetadata {
  state: "active" | "expired";
  label: "Premium expires" | "Premium expired" | "Trial ends" | "Trial ended";
  formattedDate: string;
}

type PremiumExpirationLabelContext = "premium" | "trial";

interface AuthState {
  email: string;
  password: string;
  loading: boolean;
  message: string | null;
  step: AuthStep;
  verificationCode: string;
  pendingVerification: { email: string } | null;
}

type AuthAction =
  | { type: "SET_EMAIL"; payload: string }
  | { type: "SET_PASSWORD"; payload: string }
  | { type: "SET_LOADING"; payload: boolean }
  | { type: "SET_MESSAGE"; payload: string | null }
  | { type: "SET_STEP"; payload: AuthStep }
  | { type: "SET_VERIFICATION_CODE"; payload: string }
  | { type: "SET_PENDING_VERIFICATION"; payload: { email: string } | null }
  | { type: "RESET_AUTH" };

function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case "SET_EMAIL":
      return { ...state, email: action.payload };
    case "SET_PASSWORD":
      return { ...state, password: action.payload };
    case "SET_LOADING":
      return { ...state, loading: action.payload };
    case "SET_MESSAGE":
      return { ...state, message: action.payload };
    case "SET_STEP":
      return { ...state, step: action.payload };
    case "SET_VERIFICATION_CODE":
      return { ...state, verificationCode: action.payload };
    case "SET_PENDING_VERIFICATION":
      return { ...state, pendingVerification: action.payload };
    case "RESET_AUTH":
      return {
        ...state,
        email: "",
        password: "",
        loading: false,
        message: null,
        step: "credentials",
        verificationCode: "",
        pendingVerification: null,
      };
    default:
      return state;
  }
}

const PENDING_EMAIL_VERIFICATION_FILE = "pending-email-verification.json";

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
    return "Check your inbox for a verification code. If you don't see it, tap 'Resend code' below to get a new one.";
  }
  if (normalized.includes("user already registered")) {
    return "An account already exists for this email. Try Sign In instead.";
  }
  return message.length > 0 ? message : "Authentication failed. Please try again.";
}

function isGuidanceAuthMessage(message: string): boolean {
  return message.toLowerCase().includes("check");
}

function isEmailNotConfirmedError(error: unknown): boolean {
  return error instanceof Error && error.message.toLowerCase().includes("email not confirmed");
}

function formatIsoDate(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toLocaleDateString();
}

function resolvePremiumExpirationMetadata(
  value: string | null | undefined,
  labelContext: PremiumExpirationLabelContext = "premium"
): PremiumExpirationMetadata | null {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const state: PremiumExpirationMetadata["state"] = parsed.getTime() <= Date.now() ? "expired" : "active";
  const label: PremiumExpirationMetadata["label"] =
    labelContext === "trial"
      ? state === "expired"
        ? "Trial ended"
        : "Trial ends"
      : state === "expired"
        ? "Premium expired"
        : "Premium expires";
  return {
    state,
    label,
    formattedDate: parsed.toLocaleDateString(undefined, PREMIUM_EXPIRY_DATE_FORMAT),
  };
}

function toNonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(Math.round(value), 0);
}

type AccountProfile = UserProfile & { email?: string | null };

function resolveFallbackEntitlementStatus(
  profile: AccountProfile,
  status: EntitlementStatus | null | undefined
): EntitlementStatus {
  if (status === "active" || status === "inactive") {
    return status;
  }

  const hasPremiumSignal =
    profile.isPremium || profile.planTier === "pro" || profile.role === "admin" || profile.role === "owner";
  if (hasPremiumSignal) {
    return "active";
  }

  return status ?? "inactive";
}

function resolveSubscriptionManageUrl(): string {
  return Platform.OS === "ios" ? APPLE_SUBSCRIPTION_MANAGE_URL : GOOGLE_SUBSCRIPTION_MANAGE_URL;
}

function resolveSubscriptionPlatform(): "ios" | "android" {
  return Platform.OS === "ios" ? "ios" : "android";
}

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const profile = useUserStore((state) => state.profile);
  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const monetizationState = useUserStore((state) => state.monetization);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const setUserSession = useUserStore((state) => state.setUserSession);
  const setProfile = useUserStore((state) => state.setProfile);
  const resetAudioState = useAudioStore((state) => state.resetAudioState);

  const [state, dispatch] = useReducer(authReducer, {
    email: "",
    password: "",
    loading: false,
    message: null,
    step: "credentials",
    verificationCode: "",
    pendingVerification: null,
  });
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const deletePageLabel = ACCOUNT_DELETE_URL.replace("https://", "");
  const deleteFallbackMessage = `Open ${deletePageLabel} to request account or data deletion.`;

  const savePendingVerification = useCallback((value: { email: string } | null) => {
    try {
      const fileModule = require("expo-file-system") as typeof import("expo-file-system");
      const directory = new fileModule.Directory(fileModule.Paths.document, "parsecast");
      if (!directory.exists) {
        directory.create({ intermediates: true, idempotent: true });
      }
      const file = new fileModule.File(directory, PENDING_EMAIL_VERIFICATION_FILE);
      if (!value) {
        if (file.exists) file.delete();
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
    let text: string | null = null;
    try {
      const fileModule = require("expo-file-system") as typeof import("expo-file-system");
      const file = new fileModule.File(new fileModule.Directory(fileModule.Paths.document, "parsecast"), PENDING_EMAIL_VERIFICATION_FILE);
      if (file.exists) {
        text = await file.text();
      }
    } catch (error) {
      logger.warn("auth.pending-verification.hydrate.read-failed", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    }

    if (!text) return;

    try {
      const parsed = JSON.parse(text);
      const email = typeof parsed.email === "string" ? parsed.email.trim().toLowerCase() : null;
      if (email && email.length > 0) {
        const restored = { email };
        dispatch({ type: "SET_PENDING_VERIFICATION", payload: restored });
        dispatch({ type: "SET_EMAIL", payload: restored.email });
        dispatch({ type: "SET_STEP", payload: "verify-email" });
        dispatch({ type: "SET_MESSAGE", payload: "Finish creating your account by entering the latest email code." });
        savePendingVerification(restored);
      }
    } catch (error) {
      logger.warn("auth.pending-verification.hydrate.parse-failed", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    }
  }, [savePendingVerification]);

  useFocusEffect(
    useCallback(() => {
      if (isAnonymous) {
        void hydratePendingVerification();
      }
    }, [isAnonymous, hydratePendingVerification])
  );

  useFocusEffect(
    useCallback(() => {
      if (isAnonymous || !userId) {
        return;
      }

      let active = true;
      const refreshProfile = async () => {
        try {
          const refreshedProfile = await profileService.refreshProfile(userId);
          if (active) {
            setProfile(refreshedProfile);
          }
        } catch (error) {
          logger.warn("account.profile.refresh.failed", {
            reason: error instanceof Error ? error.message : "unknown",
          });
        }
      };

      void refreshProfile();

      return () => {
        active = false;
      };
    }, [isAnonymous, setProfile, userId])
  );

  const executeAuth = useCallback(
    async (mode: AuthMode) => {
      setAuthMode(mode);
      const email = state.email.trim();
      const normalizedEmail = email.toLowerCase();
      const password = state.password;
      const domain = resolveEmailDomain(email);
      logger.info("auth.request.start", { mode, emailDomain: domain, isAnonymous });

      dispatch({ type: "SET_LOADING", payload: true });
      dispatch({ type: "SET_MESSAGE", payload: null });
      
      try {
        if (mode === "signup") {
          const res = await profileService.signUpWithEmail(email, password);
          if (res.status === "verification_required") {
            const pending = { email: res.email };
            dispatch({ type: "SET_PENDING_VERIFICATION", payload: pending });
            savePendingVerification(pending);
            dispatch({ type: "SET_STEP", payload: "verify-email" });
            dispatch({ type: "SET_VERIFICATION_CODE", payload: "" });
            dispatch({ type: "SET_PASSWORD", payload: "" });
            dispatch({ type: "SET_MESSAGE", payload: res.message });
            dispatch({ type: "SET_LOADING", payload: false });
            return;
          }
          const profile = res.profile;
          dispatch({ type: "RESET_AUTH" });
          savePendingVerification(null);
          setUserSession({ userId: profile.id, isAnonymous: false, profile });
        } else {
          const profile = await profileService.signInWithEmail(email, password);
          dispatch({ type: "RESET_AUTH" });
          savePendingVerification(null);
          setUserSession({ userId: profile.id, isAnonymous: false, profile });
        }
      } catch (err) {
        if (mode === "signin" && isEmailNotConfirmedError(err)) {
          const pending = { email: normalizedEmail };
          dispatch({ type: "SET_PENDING_VERIFICATION", payload: pending });
          savePendingVerification(pending);
          dispatch({ type: "SET_STEP", payload: "verify-email" });
          dispatch({ type: "SET_VERIFICATION_CODE", payload: "" });
          dispatch({ type: "SET_PASSWORD", payload: "" });
          dispatch({ type: "SET_MESSAGE", payload: inferFriendlyAuthError(err) });
          dispatch({ type: "SET_LOADING", payload: false });
          return;
        }
        logger.error("auth.request.failed", err, { mode, emailDomain: domain });
        dispatch({ type: "SET_MESSAGE", payload: inferFriendlyAuthError(err) });
        dispatch({ type: "SET_LOADING", payload: false });
      }
    },
    [isAnonymous, savePendingVerification, setUserSession, setAuthMode, state.email, state.password]
  );

  const executeVerifyCode = useCallback(async () => {
    const email = state.pendingVerification?.email ?? state.email.trim();
    const code = state.verificationCode.trim();
    logger.info("auth.verify-code.start", { email });

    dispatch({ type: "SET_LOADING", payload: true });
    dispatch({ type: "SET_MESSAGE", payload: null });

    try {
      const profile = await profileService.verifyEmailCode(email, code);
      dispatch({ type: "RESET_AUTH" });
      savePendingVerification(null);
      setUserSession({ userId: profile.id, isAnonymous: false, profile });
    } catch (err) {
      logger.error("auth.verify-code.failed", err, { email });
      dispatch({ type: "SET_MESSAGE", payload: inferFriendlyAuthError(err) });
      dispatch({ type: "SET_LOADING", payload: false });
    }
  }, [savePendingVerification, setUserSession, state.email, state.pendingVerification?.email, state.verificationCode]);

  const executeResendCode = useCallback(async () => {
    const email = state.pendingVerification?.email ?? state.email.trim();
    logger.info("auth.resend-code.start", { email });

    dispatch({ type: "SET_LOADING", payload: true });
    dispatch({ type: "SET_MESSAGE", payload: null });

    try {
      await profileService.resendSignUpCode(email);
      dispatch({ type: "SET_MESSAGE", payload: "Verification code sent. Check your inbox for the latest code." });
      dispatch({ type: "SET_LOADING", payload: false });
    } catch (err) {
      logger.error("auth.resend-code.failed", err, { email });
      dispatch({ type: "SET_MESSAGE", payload: inferFriendlyAuthError(err) });
      dispatch({ type: "SET_LOADING", payload: false });
    }
  }, [state.email, state.pendingVerification?.email]);

  const handleSignOut = useCallback(() => {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          dispatch({ type: "SET_LOADING", payload: true });
          try {
            await profileService.signOut();
            resetAudioState();
            const anon = await profileService.bootstrapSession();
            setUserSession({ userId: anon.profile.id, isAnonymous: true, profile: anon.profile });
            dispatch({ type: "SET_LOADING", payload: false });
          } catch (err) {
            Alert.alert("Error", "Failed to sign out. Please try again.");
            dispatch({ type: "SET_LOADING", payload: false });
          }
        },
      },
    ]);
  }, [resetAudioState, setUserSession]);

  const handleOpenDeletePage = useCallback(async () => {
    try {
      const supported = await Linking.canOpenURL(ACCOUNT_DELETE_URL);
      if (!supported) {
        Alert.alert("Delete request unavailable", deleteFallbackMessage);
        return;
      }

      await Linking.openURL(ACCOUNT_DELETE_URL);
    } catch {
      Alert.alert("Delete request unavailable", deleteFallbackMessage);
    }
  }, [deleteFallbackMessage]);

  const premiumSummary = useMemo<PremiumAccountSummary | null>(() => {
    if (!profile) {
      return null;
    }

    const accountProfile = profile as AccountProfile;
    const entitlements = monetizationState?.entitlements;
    const entitlementStatus = resolveFallbackEntitlementStatus(accountProfile, entitlements?.proAccess);
    const generationAccess: Entitlements["generationAccess"] = entitlements?.generationAccess ?? "unknown";
    const isPremium = typeof entitlements?.isPremium === "boolean" ? entitlements.isPremium : Boolean(accountProfile.isPremium);
    const premiumExpiresAt = entitlements?.premiumExpiresAt ?? accountProfile.premiumExpiresAt;

    return resolvePremiumAccountSummary({
      planTier: accountProfile.planTier,
      isPremium,
      premiumExpiresAt,
      entitlementStatus,
      generationAccess,
      trialGenerationsRemaining: entitlements?.trialGenerationsRemaining ?? accountProfile.trialGenerationsRemaining,
      subscriptionCredits: entitlements?.subscriptionCredits ?? accountProfile.subscriptionCredits,
      proGenerationsRemaining:
        entitlements?.proGenerationsRemaining ?? entitlements?.subscriptionCredits ?? accountProfile.subscriptionCredits,
      rewardedGrantCount: entitlements?.rewardedGrantCount ?? accountProfile.rewardedGrantCount,
    });
  }, [monetizationState, profile]);

  const handleOpenPremiumPlans = useCallback(() => {
    router.push(ACCOUNT_PAYWALL_ROUTE);
  }, []);

  const handleManageSubscription = useCallback(async () => {
    const targetUrl = resolveSubscriptionManageUrl();
    const fallbackMessage = "Open your App Store or Play Store subscriptions page to manage billing.";

    try {
      const supported = await Linking.canOpenURL(targetUrl);
      if (!supported) {
        Alert.alert("Subscription management unavailable", fallbackMessage);
        return;
      }

      await Linking.openURL(targetUrl);
    } catch {
      Alert.alert("Subscription management unavailable", fallbackMessage);
    }
  }, []);

  if (!isAnonymous && profile) {
    const accountProfile = profile as AccountProfile;
    const entitlements = monetizationState?.entitlements;
    const membershipBalances = {
      proGenerationsRemaining: toNonNegativeInt(
        entitlements?.proGenerationsRemaining ?? entitlements?.subscriptionCredits ?? accountProfile.subscriptionCredits
      ),
      trialGenerationsRemaining: toNonNegativeInt(
        entitlements?.trialGenerationsRemaining ?? accountProfile.trialGenerationsRemaining
      ),
    };
    const expirationLabelContext: PremiumExpirationLabelContext =
      premiumSummary?.statusLabel.toLowerCase().includes("trial") === true ? "trial" : "premium";
    const premiumExpiration = resolvePremiumExpirationMetadata(
      entitlements?.premiumExpiresAt ?? accountProfile.premiumExpiresAt,
      expirationLabelContext
    );

    return (
      <ScrollView style={ui.screen} contentContainerStyle={[ui.contentContainer, { paddingTop: 0 }]}>
        <View style={[ui.headingContainer, { paddingTop: insets.top + spacing.sm, marginBottom: spacing.md }]}>
          <Text style={ui.headingTitle}>Account</Text>
          <Text style={ui.headingSubtitle}>Manage subscriptions and data requests in one place.</Text>
        </View>

        <UserProfileSection
          profile={accountProfile}
          premiumSummary={premiumSummary}
          premiumExpiration={premiumExpiration}
          membershipBalances={membershipBalances}
          onOpenPremiumPlans={handleOpenPremiumPlans}
          onManageSubscription={handleManageSubscription}
          loading={state.loading}
          ui={ui}
          styles={styles}
          palette={palette}
        />
        {state.message && (
          <View style={[ui.card, { borderColor: palette.success }]}>
            <Text style={[ui.bodyText, { color: palette.success }]}>{state.message}</Text>
          </View>
        )}
        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Account Actions</Text>
          <Pressable style={ui.secondaryButton} onPress={handleSignOut} disabled={state.loading}>
            <Text style={ui.secondaryButtonText}>Sign Out</Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            style={[ui.secondaryButton, styles.accountActionButton]}
            onPress={handleOpenDeletePage}
            disabled={state.loading}
          >
            <Text style={[ui.secondaryButtonText, styles.deleteLinkText]}>Delete Account or Account Data</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView style={ui.screen} contentContainerStyle={[ui.contentContainer, { paddingTop: 0 }]}>
        <View style={[ui.headingContainer, { paddingTop: insets.top + spacing.sm, marginBottom: spacing.md }]}>
          <Text style={ui.headingTitle}>Account</Text>
          <Text style={ui.headingSubtitle}>Sign in to manage subscriptions, sync your library, and update account preferences.</Text>
        </View>

        <View style={ui.card}>
          <Text style={ui.sectionTitle}>Why create an account</Text>
          <Text style={ui.bodyText}>{SIGNUP_BONUS_MESSAGE}</Text>
        </View>

        {readOnlyModeEnabled && (
          <View style={[ui.card, { borderColor: palette.warning }]}>
            <Text style={[ui.sectionTitle, { color: palette.warning }]}>Maintenance Mode</Text>
            <Text style={ui.bodyText}>Sign in is currently disabled while we upgrade our systems. Please check back later.</Text>
          </View>
        )}

        {!readOnlyModeEnabled && (
          <View style={ui.card}>
            {state.step === "credentials" ? (
              <AuthCredentialsForm
                email={state.email}
                password={state.password}
                loading={state.loading}
                message={state.message}
                onEmailChange={(val: string) => dispatch({ type: "SET_EMAIL", payload: val })}
                onPasswordChange={(val: string) => dispatch({ type: "SET_PASSWORD", payload: val })}
                authMode={authMode}
                onSignIn={() => executeAuth("signin")}
                onSignUp={() => executeAuth("signup")}
                palette={palette}
                ui={ui}
                styles={styles}
              />
            ) : (
              <AuthVerifyEmailForm
                email={state.pendingVerification?.email ?? state.email}
                code={state.verificationCode}
                loading={state.loading}
                message={state.message}
                onCodeChange={(val: string) => dispatch({ type: "SET_VERIFICATION_CODE", payload: val })}
                onVerify={executeVerifyCode}
                onResend={executeResendCode}
                onBack={() => {
                  setAuthMode("signin");
                  dispatch({ type: "SET_STEP", payload: "credentials" });
                }}
                palette={palette}
                ui={ui}
                styles={styles}
              />
            )}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

interface UserProfileSectionProps {
  profile: AccountProfile;
  premiumSummary: PremiumAccountSummary | null;
  premiumExpiration: PremiumExpirationMetadata | null;
  membershipBalances: {
    proGenerationsRemaining: number;
    trialGenerationsRemaining: number;
  };
  onOpenPremiumPlans: () => void;
  onManageSubscription: () => Promise<void>;
  loading: boolean;
  ui: ReturnType<typeof createAppUiStyles>;
  styles: ReturnType<typeof createStyles>;
  palette: AppPalette;
}

function resolveStatusBadgeStyle(
  status: PremiumAccountSummary["status"],
  palette: AppPalette
): { backgroundColor: string; textColor: string } {
  if (status === "premium") {
    return {
      backgroundColor: palette.accent,
      textColor: "#000000",
    };
  }

  if (status === "free") {
    return {
      backgroundColor: palette.border,
      textColor: palette.textPrimary,
    };
  }

  if (status === "pending") {
    return {
      backgroundColor: palette.warning,
      textColor: "#000000",
    };
  }

  return {
    backgroundColor: palette.surfaceElevated,
    textColor: palette.textPrimary,
  };
}

function UserProfileSection({
  profile,
  premiumSummary,
  premiumExpiration,
  membershipBalances,
  onOpenPremiumPlans,
  onManageSubscription,
  loading,
  ui,
  styles,
  palette,
}: UserProfileSectionProps) {
  const memberSince = formatIsoDate(profile.createdAt);
  const summary =
    premiumSummary ??
    resolvePremiumAccountSummary({
      planTier: profile.planTier,
      isPremium: profile.isPremium,
      premiumExpiresAt: profile.premiumExpiresAt,
      entitlementStatus: profile.isPremium ? "active" : "unknown",
      generationAccess: "unknown",
      trialGenerationsRemaining: profile.trialGenerationsRemaining,
      subscriptionCredits: profile.subscriptionCredits,
      proGenerationsRemaining: profile.subscriptionCredits,
      rewardedGrantCount: profile.rewardedGrantCount,
    });
  const badgeStyle = resolveStatusBadgeStyle(summary.status, palette);
  const contactLabel =
    typeof profile.email === "string" && profile.email.trim().length > 0
      ? profile.email
      : "Signed-in member";
  const primaryActionHandler =
    summary.primaryAction === "manage"
      ? () => {
          void onManageSubscription();
        }
      : onOpenPremiumPlans;
  const subscriptionPlatform = resolveSubscriptionPlatform();
  const recurringDisclosure = getRecurringSubscriptionDisclosure(subscriptionPlatform);
  const manageSubscriptionLabel = getSubscriptionManageLabel(subscriptionPlatform);

  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Account Overview</Text>
      <View style={styles.profileRow}>
        <View style={styles.profileInfo}>
          <Text style={ui.bodyText}>{contactLabel}</Text>
          <Text style={ui.bodyText}>{memberSince ? `Member since ${memberSince}` : "Member profile active"}</Text>
        </View>
        <View style={[styles.tierBadge, { backgroundColor: badgeStyle.backgroundColor }]}>
          <Text style={[styles.tierText, { color: badgeStyle.textColor }]}>{summary.status.toUpperCase()}</Text>
        </View>
      </View>
      <View style={styles.membershipCard}>
        <View style={styles.membershipStatusRow}>
          <Text style={[ui.bodyText, styles.membershipTitle]}>{summary.statusLabel}</Text>
        </View>
        <Text style={ui.bodyText}>{summary.statusDetail}</Text>
        <Text style={[ui.bodyText, styles.membershipEntitlementDetail]}>{summary.entitlementDetail}</Text>
        {premiumExpiration ? (
          <View style={styles.membershipMetricRow}>
            <Text style={[ui.bodyText, styles.membershipMetricLabel]}>{premiumExpiration.label}</Text>
            <Text
              style={[
                styles.membershipMetricValue,
                premiumExpiration.state === "expired" ? styles.membershipMetricValueExpired : null,
              ]}
            >
              {premiumExpiration.formattedDate}
            </Text>
          </View>
        ) : null}
        <View style={styles.membershipMetricRow}>
          <Text style={[ui.bodyText, styles.membershipMetricLabel]}>Pro generations remaining</Text>
          <Text style={styles.membershipMetricValue}>{membershipBalances.proGenerationsRemaining}</Text>
        </View>
        <View style={styles.membershipMetricRow}>
          <Text style={[ui.bodyText, styles.membershipMetricLabel]}>Trial generations left</Text>
          <Text style={styles.membershipMetricValue}>{membershipBalances.trialGenerationsRemaining}</Text>
        </View>
        <Pressable
          style={[ui.primaryButton, styles.membershipPrimaryAction, loading && { opacity: 0.7 }]}
          onPress={primaryActionHandler}
          disabled={loading}
        >
          <Text style={ui.primaryButtonText}>{summary.primaryActionLabel}</Text>
        </Pressable>
        {summary.showManageAction ? (
          <Pressable
            style={[ui.secondaryButton, styles.membershipSecondaryAction, loading && { opacity: 0.7 }]}
            onPress={() => {
              void onManageSubscription();
            }}
            disabled={loading}
          >
            <Text style={ui.secondaryButtonText}>Manage Subscription</Text>
          </Pressable>
        ) : null}
        <View style={styles.membershipBillingRow}>
          <Text style={[ui.bodyText, styles.membershipBillingText]}>{recurringDisclosure}</Text>
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={() => {
              void onManageSubscription();
            }}
          >
            <Text style={styles.membershipBillingLink}>{manageSubscriptionLabel}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function AuthCredentialsForm({ email, password, loading, message, authMode, onEmailChange, onPasswordChange, onSignIn, onSignUp, palette, ui, styles }: any) {
  const passwordInputRef = useRef<TextInput>(null);
  const isSignUp = authMode === "signup";
  const submitHandler = isSignUp ? onSignUp : onSignIn;

  return (
    <View>
      <Text style={ui.sectionTitle}>{isSignUp ? "Create Account" : "Sign In"}</Text>
      <Text style={[ui.bodyText, styles.authHint]}>
        {isSignUp ? "Already have an account? Sign in below." : "New here? Create an account below."}
      </Text>
      <TextInput
        style={[styles.input, { color: palette.textPrimary, borderColor: palette.border }]}
        placeholder="Email"
        placeholderTextColor={palette.textMuted}
        value={email}
        onChangeText={onEmailChange}
        autoCapitalize="none"
        keyboardType="email-address"
        editable={!loading}
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => {
          passwordInputRef.current?.focus();
        }}
      />
      <TextInput
        style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, marginTop: spacing.md }]}
        placeholder="Password"
        placeholderTextColor={palette.textMuted}
        value={password}
        onChangeText={onPasswordChange}
        secureTextEntry
        editable={!loading}
        ref={passwordInputRef}
        returnKeyType="go"
        onSubmitEditing={() => {
          if (!loading) {
            submitHandler();
          }
        }}
      />
      {message && <Text style={[styles.authMessage, { color: isGuidanceAuthMessage(message) ? palette.success : palette.danger }]}>{message}</Text>}
      <Pressable style={[ui.primaryButton, { marginTop: spacing.lg }, loading && { opacity: 0.7 }]} onPress={onSignIn} disabled={loading}>
        <Text style={ui.primaryButtonText}>{loading ? "Please wait..." : "Sign In"}</Text>
      </Pressable>
      <Pressable style={[ui.secondaryButton, { marginTop: spacing.md }]} onPress={onSignUp} disabled={loading}>
        <Text style={ui.secondaryButtonText}>Create Account</Text>
      </Pressable>
    </View>
  );
}

function AuthVerifyEmailForm({ email, code, loading, message, onCodeChange, onVerify, onResend, onBack, palette, ui, styles }: any) {
  return (
    <View>
      <Text style={ui.sectionTitle}>Verify your email</Text>
      <Text style={[ui.bodyText, { marginBottom: spacing.md }]}>Enter the 6-digit code sent to {email}</Text>
      <TextInput
        style={[styles.input, { color: palette.textPrimary, borderColor: palette.border }]}
        placeholder="6-digit code"
        placeholderTextColor={palette.textMuted}
        value={code}
        onChangeText={onCodeChange}
        keyboardType="number-pad"
        maxLength={6}
        editable={!loading}
        returnKeyType="done"
        onSubmitEditing={() => {
          if (!loading) {
            onVerify();
          }
        }}
      />
      {message && <Text style={[styles.authMessage, { color: isGuidanceAuthMessage(message) ? palette.success : palette.danger }]}>{message}</Text>}
      <Pressable style={[ui.primaryButton, { marginTop: spacing.lg }]} onPress={onVerify} disabled={loading}>
        <Text style={ui.primaryButtonText}>{loading ? "Verifying..." : "Verify Code"}</Text>
      </Pressable>
      <Pressable style={[ui.secondaryButton, { marginTop: spacing.md }]} onPress={onResend} disabled={loading}>
        <Text style={ui.secondaryButtonText}>Resend Code</Text>
      </Pressable>
      <Pressable style={[ui.secondaryButton, { marginTop: spacing.md }]} onPress={onBack} disabled={loading}>
        <Text style={ui.secondaryButtonText}>Back to Sign In</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (palette: AppPalette) => StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: 12,
    fontSize: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  authMessage: {
    fontSize: 14,
    marginTop: spacing.md,
    textAlign: "center",
  },
  authHint: {
    marginTop: spacing.xs,
  },
  accountActionButton: {
    marginTop: spacing.md,
  },
  deleteLinkText: {
    color: palette.danger,
    fontWeight: "600",
    textAlign: "center",
  },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  profileInfo: {
    flex: 1,
  },
  tierBadge: {
    borderRadius: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  tierText: {
    color: "#000000",
    fontSize: 12,
    fontWeight: "800",
  },
  membershipCard: {
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  membershipTitle: {
    color: palette.textPrimary,
    fontWeight: "700",
  },
  membershipStatusRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  membershipEntitlementDetail: {
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
  },
  membershipMetricRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.xs,
  },
  membershipMetricLabel: {
    color: palette.textSecondary,
    flex: 1,
    marginRight: spacing.sm,
  },
  membershipMetricValue: {
    color: palette.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  membershipMetricValueExpired: {
    color: palette.danger,
  },
  membershipPrimaryAction: {
    marginTop: spacing.lg,
  },
  membershipSecondaryAction: {
    marginTop: spacing.sm,
  },
  membershipBillingRow: {
    marginTop: spacing.md,
  },
  membershipBillingText: {
    color: palette.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  membershipBillingLink: {
    color: palette.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    marginTop: spacing.xs,
  },
});
