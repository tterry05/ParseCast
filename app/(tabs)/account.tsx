import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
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

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { ProfileService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

const profileService = new ProfileService();

type AuthMode = "signin" | "signup";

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

  return message.length > 0 ? message : "Authentication failed. Please try again.";
}

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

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

  useFocusEffect(
    useCallback(() => {
      recordAuthFunnelEvent("account_screen_opened");
    }, [recordAuthFunnelEvent])
  );

  const handleAuth = async (mode: AuthMode) => {
    const trimmedEmail = authEmail.trim();
    if (trimmedEmail.length === 0 || authPassword.length === 0) {
      setAuthMessage("Enter both email and password to continue.");
      return;
    }

    setAuthLoading(true);
    setAuthMessage(null);
    try {
      const nextProfile =
        mode === "signup"
          ? await profileService.signUpWithEmail(trimmedEmail, authPassword)
          : await profileService.signInWithEmail(trimmedEmail, authPassword);

      setUserSession({
        userId: nextProfile.id,
        isAnonymous: false,
        profile: nextProfile,
      });
      setLastSignOutReason(null);
      setAuthGuidance(null);
      recordAuthFunnelEvent("auth_success");
      setAuthPassword("");
      setAuthMessage(
        mode === "signup"
          ? "Account created. Check your inbox to verify your email before your next sign-in."
          : "Signed in successfully."
      );
    } catch (error) {
      recordAuthFunnelEvent("auth_failure");
      setAuthMessage(inferFriendlyAuthError(error));
    } finally {
      setAuthLoading(false);
    }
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
      setAuthMessage("Signed out. You're now in anonymous mode.");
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
                    disabled={authLoading}
                  >
                    <Text style={ui.primaryButtonText}>{authLoading ? "Working…" : "Sign In"}</Text>
                  </Pressable>
                  <Pressable
                    style={[ui.secondaryButton, styles.authButton]}
                    onPress={() => void handleAuth("signup")}
                    disabled={authLoading}
                  >
                    <Text style={ui.secondaryButtonText}>Create Account</Text>
                  </Pressable>
                </View>
              </View>
            </KeyboardAvoidingView>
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
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Navigation</Text>
        <Text style={ui.bodyText}>Return to Settings at any time to update voice and membership controls.</Text>
        <Pressable style={ui.secondaryButton} onPress={() => router.push("/(tabs)/settings")}>
          <Text style={ui.secondaryButtonText}>Open Settings</Text>
        </Pressable>
      </View>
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
    authMessage: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
      marginTop: spacing.sm,
    },
  });
