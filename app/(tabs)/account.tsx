import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useReducer, useState } from "react";
import {
  Alert,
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

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { ProfileService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import { createClientLogger } from "@/src/utils/client-logger";

const profileService = new ProfileService();
const logger = createClientLogger("account-auth");

type AuthMode = "signin" | "signup";
type AuthStep = "credentials" | "verify-email";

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

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const setUserSession = useUserStore((state) => state.setUserSession);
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

  const executeAuth = useCallback(
    async (mode: AuthMode) => {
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
    [isAnonymous, savePendingVerification, setUserSession, state.email, state.password]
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

  const handleDeleteAccount = useCallback(() => {
    Alert.alert("Delete Account", "This permanently deletes your profile and saved library data. This action cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete Account",
        style: "destructive",
        onPress: async () => {
          dispatch({ type: "SET_LOADING", payload: true });
          try {
            await profileService.deleteAccount();
            await profileService.signOut();
            resetAudioState();
            const anon = await profileService.bootstrapSession();
            dispatch({ type: "SET_MESSAGE", payload: "Your account has been deleted. You're now in anonymous mode." });
            setUserSession({ userId: anon.profile.id, isAnonymous: true, profile: anon.profile });
            dispatch({ type: "SET_LOADING", payload: false });
          } catch (err) {
            Alert.alert("Error", "Failed to delete account. Please try again.");
            dispatch({ type: "SET_LOADING", payload: false });
          }
        },
      },
    ]);
  }, [resetAudioState, setUserSession]);

  if (!isAnonymous && profile) {
    return (
      <ScrollView style={ui.screen} contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm }]}>
        <UserProfileSection profile={profile} ui={ui} styles={styles} />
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
          <Pressable style={[ui.secondaryButton, { marginTop: spacing.md }]} onPress={handleDeleteAccount} disabled={state.loading}>
            <Text style={[ui.secondaryButtonText, { color: palette.danger }]}>Delete Account</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView style={ui.screen} contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm }]}>
        <View style={ui.heroCard}>
          <Text style={ui.heroTitle}>Account</Text>
          <Text style={ui.heroSubtitle}>Sign in to sync your library and preferences across devices.</Text>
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
                onBack={() => dispatch({ type: "SET_STEP", payload: "credentials" })}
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

function UserProfileSection({ profile, ui, styles }: { profile: any; ui: any; styles: any }) {
  return (
    <View style={ui.card}>
      <Text style={ui.sectionTitle}>Profile</Text>
      <View style={styles.profileRow}>
        <View style={styles.profileInfo}>
          <Text style={ui.bodyText}>{profile.email}</Text>
          <Text style={ui.bodyText}>Member since {new Date(profile.createdAt).toLocaleDateString()}</Text>
        </View>
        <View style={[styles.tierBadge, { backgroundColor: profile.planTier === "pro" ? colors.dark.accent : colors.dark.border }]}>
          <Text style={styles.tierText}>{profile.planTier.toUpperCase()}</Text>
        </View>
      </View>
    </View>
  );
}

function AuthCredentialsForm({ email, password, loading, message, onEmailChange, onPasswordChange, onSignIn, onSignUp, palette, ui, styles }: any) {
  return (
    <View>
      <Text style={ui.sectionTitle}>Sign In or Create Account</Text>
      <TextInput
        style={[styles.input, { color: palette.textPrimary, borderColor: palette.border }]}
        placeholder="Email"
        placeholderTextColor={palette.textMuted}
        value={email}
        onChangeText={onEmailChange}
        autoCapitalize="none"
        keyboardType="email-address"
        editable={!loading}
      />
      <TextInput
        style={[styles.input, { color: palette.textPrimary, borderColor: palette.border, marginTop: spacing.md }]}
        placeholder="Password"
        placeholderTextColor={palette.textMuted}
        value={password}
        onChangeText={onPasswordChange}
        secureTextEntry
        editable={!loading}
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
});
