import type { ProfileRow, UserProfile, UserQuotaRow } from "@/src/types";
import type { User } from "@supabase/supabase-js";
import { runtimeConfig } from "@/src/config/runtime";
import { invokeEdgeFunction, mapFunctionError } from "@/src/services/edge-function.service";
import { supabase } from "@/src/services/supabase";

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message.length > 0) {
      return message;
    }
  }

  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") {
      const trimmed = message.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  return fallback;
}

function normalizeProfileRole(role: string | null | undefined): UserProfile["role"] {
  const normalized = role?.trim().toLowerCase();
  if (normalized === "admin" || normalized === "owner") {
    return normalized;
  }
  return "user";
}

export function mapProfileRow(row: ProfileRow): UserProfile {
  const charsUsedToday = row.daily_chars_used ?? row.daily_count;
  const baseCharLimit = row.daily_char_limit ?? row.daily_limit;
  const adRewardChars = row.ad_reward_chars ?? 0;
  const totalBudgetChars = Math.max(baseCharLimit + adRewardChars, 0);
  const remainingChars = Math.max(totalBudgetChars - charsUsedToday, 0);
  const trialGenerationsRemaining = Math.max(row.trial_generations_remaining ?? 0, 0);
  const subscriptionCredits = Math.max(row.subscription_credits ?? 0, 0);
  const creditBalance = Math.max(row.credit_balance ?? 0, 0);
  const isPremium = Boolean(row.is_premium);
  const premiumExpiresAt = row.premium_expires_at ?? null;
  const rewardedGrantCount = Math.max(row.rewarded_grant_count ?? 0, 0);

  return {
    id: row.id,
    role: normalizeProfileRole(row.role),
    planTier: row.plan_tier,
    dailyCount: row.daily_count,
    dailyLimit: row.daily_limit,
    dailyCharsUsed: charsUsedToday,
    dailyCharLimit: baseCharLimit,
    adRewardChars,
    adRewardCounter: row.ad_reward_counter ?? 0,
    lastResetAt: row.last_reset_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    trialGenerationsRemaining,
    subscriptionCredits,
    creditBalance,
    isPremium,
    premiumExpiresAt,
    rewardedGrantCount,
    quota: {
      charsUsedToday,
      baseCharLimit,
      adRewardChars,
      totalBudgetChars,
      remainingChars,
      resetAt: row.last_reset_at,
    },
    libraryItemCount: row.library_item_count,
    preferredVoice: row.preferred_voice,
    preferredPlaybackSpeed: row.preferred_playback_speed ?? 1,
    preferredAudioQuality: row.preferred_audio_quality ?? "standard",
  };
}

function mergeProfileWithQuota(profile: ProfileRow, quota: UserQuotaRow | null): ProfileRow {
  if (!quota) {
    return profile;
  }

  return {
    ...profile,
    daily_chars_used: quota.daily_chars_used,
    daily_char_limit: quota.daily_char_limit,
    ad_reward_chars: quota.ad_reward_chars,
    ad_reward_counter: quota.ad_reward_counter,
    last_reset_at: quota.last_reset_at,
    trial_generations_remaining: quota.trial_generations_remaining,
    subscription_credits: quota.subscription_credits,
    credit_balance: quota.credit_balance,
    rewarded_grant_count: quota.rewarded_grant_count,
  };
}

type DeleteOperationMode = "account" | "data";

interface DeleteOperationResponse {
  deleted: true;
  mode: DeleteOperationMode | null;
}

function normalizeDeleteOperationMode(value: unknown): DeleteOperationMode | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "account") {
    return "account";
  }

  if (normalized === "data") {
    return "data";
  }

  return null;
}

function parseDeleteOperationResponse(
  payload: unknown,
  expectedMode: DeleteOperationMode
): DeleteOperationResponse | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if (record.deleted !== true) {
    return null;
  }

  const resolvedMode = normalizeDeleteOperationMode(record.mode);
  if (resolvedMode && resolvedMode !== expectedMode) {
    return null;
  }

  if (!resolvedMode && expectedMode === "data") {
    return null;
  }

  return {
    deleted: true,
    mode: resolvedMode,
  };
}

export interface IProfileService {
  bootstrapAnonymousProfile(captchaToken?: string): Promise<UserProfile>;
  bootstrapSession(captchaToken?: string): Promise<BootstrapSessionResult>;
  repairSession(maxAttempts?: number): Promise<SessionRepairResult>;
  refreshProfile(userId: string): Promise<UserProfile>;
  signInWithEmail(email: string, password: string, captchaToken?: string): Promise<UserProfile>;
  signUpWithEmail(email: string, password: string, captchaToken?: string): Promise<SignUpWithEmailResult>;
  verifyEmailCode(email: string, code: string, captchaToken?: string): Promise<UserProfile>;
  resendSignUpCode(email: string, captchaToken?: string): Promise<void>;
  deleteAccount(): Promise<void>;
  deleteData(): Promise<void>;
  signOut(): Promise<void>;
}

export interface SessionRepairResult {
  attempts: number;
  success: boolean;
  forcedReauthRequired: boolean;
  guidanceMessage: string | null;
  failureReason: string | null;
  recoveredUser: User | null;
}

export interface BootstrapSessionResult {
  profile: UserProfile;
  isAnonymous: boolean;
  sessionRepair: Omit<SessionRepairResult, "recoveredUser">;
}

export type SignUpWithEmailResult =
  | {
      status: "signed_in";
      profile: UserProfile;
    }
  | {
      status: "verification_required";
      email: string;
      userId: string;
      message: string;
    };

const DEFAULT_SESSION_REPAIR_ATTEMPTS = 3;
const SESSION_REPAIR_RETRY_DELAY_MS = 250;
const FORCED_REAUTH_GUIDANCE_MESSAGE =
  "We couldn't safely restore your previous account session. Please sign in again to continue syncing your library.";
const DUPLICATE_EMAIL_SIGN_UP_MESSAGE = "An account already exists for this email. Try Sign In instead.";
const PROFILE_SERVICE_LOG_PREFIX = "[ProfileService]";

const BOOTSTRAP_USER_SAFE_MESSAGES = {
  missingConfig: "ParseCast is still getting things ready. Please try again in a moment.",
  networkFailure: "We couldn't connect while starting ParseCast. Check your connection and try again.",
  sessionFailure: "We couldn't restore your session right now. Please try again.",
  anonymousSignInFailure: "We couldn't start anonymous mode right now. Please try again.",
  captchaFailure: "Captcha verification failed. Please complete the check and try again.",
  profileFailure: "We couldn't load your profile right now. Please try again.",
} as const;

type ProfileServiceLogLevel = "info" | "warn" | "error";
type ProfileServiceLogData = Record<string, boolean | number | string | null>;
type BootstrapUserSafeErrorKind =
  | "missing-config"
  | "network-failure"
  | "session-failure"
  | "anonymous-sign-in-failure"
  | "captcha-failure"
  | "profile-failure";

function logProfileService(level: ProfileServiceLogLevel, event: string, data: ProfileServiceLogData = {}): void {
  const label = `${PROFILE_SERVICE_LOG_PREFIX} ${event}`;
  switch (level) {
    case "info":
      console.info(label, data);
      return;
    case "warn":
      console.warn(label, data);
      return;
    case "error":
      console.error(label, data);
      return;
    default:
      return;
  }
}

type CaptchaTokenStatus = "missing" | "invalid" | "received";

function resolveCaptchaToken(captchaToken?: string): { token: string | null; status: CaptchaTokenStatus } {
  if (typeof captchaToken !== "string") {
    return {
      token: null,
      status: "missing",
    };
  }

  const trimmedToken = captchaToken.trim();
  if (trimmedToken.length === 0) {
    return {
      token: null,
      status: "invalid",
    };
  }

  return {
    token: trimmedToken,
    status: "received",
  };
}

function hasCaptchaToken(captchaToken?: string): boolean {
  return resolveCaptchaToken(captchaToken).status === "received";
}

function resolveEmailDomain(email: string): string | null {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length === 0) {
    return null;
  }

  const atIndex = normalizedEmail.lastIndexOf("@");
  if (atIndex <= 0 || atIndex === normalizedEmail.length - 1) {
    return null;
  }

  return normalizedEmail.slice(atIndex + 1);
}

function isCaptchaRelatedError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("captcha") ||
    normalized.includes("hcaptcha") ||
    normalized.includes("challenge expired") ||
    normalized.includes("challenge required") ||
    normalized.includes("challenge has expired")
  );
}

function isDuplicateEmailSignUpResponse(user: User, session: unknown): boolean {
  if (session) {
    return false;
  }

  return Array.isArray(user.identities) && user.identities.length === 0;
}

function isUserQuotaAccessDeniedError(error: { code?: string | null; message: string }): boolean {
  const normalizedMessage = error.message.trim().toLowerCase();
  return (
    error.code === "42501" ||
    normalizedMessage.includes("permission denied for table user_quotas") ||
    (normalizedMessage.includes("row-level security") && normalizedMessage.includes("user_quotas"))
  );
}

function getBootstrapUserSafeMessage(kind: BootstrapUserSafeErrorKind): string {
  switch (kind) {
    case "missing-config":
      return BOOTSTRAP_USER_SAFE_MESSAGES.missingConfig;
    case "network-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.networkFailure;
    case "session-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.sessionFailure;
    case "anonymous-sign-in-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.anonymousSignInFailure;
    case "captcha-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.captchaFailure;
    case "profile-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.profileFailure;
    default:
      return BOOTSTRAP_USER_SAFE_MESSAGES.sessionFailure;
  }
}

function mapSessionFailureToUserSafeKind(message: string): BootstrapUserSafeErrorKind {
  return isTransientSessionError(message) ? "network-failure" : "session-failure";
}

class BootstrapUserSafeError extends Error {
  readonly kind: BootstrapUserSafeErrorKind;

  constructor(kind: BootstrapUserSafeErrorKind) {
    super(getBootstrapUserSafeMessage(kind));
    this.name = "BootstrapUserSafeError";
    this.kind = kind;
  }
}

function isAnonymousProviderDisabled(message: string): boolean {
  const normalizedMessage = message.toLowerCase();
  return (
    normalizedMessage.includes("anonymous sign-ins are disabled") ||
    normalizedMessage.includes("anonymous provider is disabled")
  );
}

function isAnonymousSupabaseUser(user: User | null | undefined): boolean {
  if (!user) {
    return false;
  }

  if (typeof user.is_anonymous === "boolean") {
    return user.is_anonymous;
  }

  const provider = user.app_metadata?.provider;
  if (typeof provider === "string") {
    return provider.toLowerCase() === "anonymous";
  }

  const providers = user.app_metadata?.providers;
  if (Array.isArray(providers)) {
    return providers.some((candidate) => typeof candidate === "string" && candidate.toLowerCase() === "anonymous");
  }

  return Array.isArray(user.identities)
    ? user.identities.some(
        (identity) => typeof identity?.provider === "string" && identity.provider.toLowerCase() === "anonymous"
      )
    : false;
}

function isLikelyInvalidTokenError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("invalid refresh token") ||
    normalized.includes("refresh token not found") ||
    normalized.includes("refresh token has been revoked") ||
    normalized.includes("jwt expired") ||
    normalized.includes("token has expired") ||
    normalized.includes("invalid jwt") ||
    normalized.includes("invalid token")
  );
}

function isTransientSessionError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("network") ||
    normalized.includes("timed out") ||
    normalized.includes("timeout") ||
    normalized.includes("connection") ||
    normalized.includes("fetch")
  );
}

function isMissingSessionError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("auth session missing") ||
    normalized.includes("session missing") ||
    normalized.includes("no user session")
  );
}

function isSessionRepairableError(message: string): boolean {
  return isLikelyInvalidTokenError(message) || isTransientSessionError(message);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ProfileService implements IProfileService {
  async bootstrapAnonymousProfile(captchaToken?: string): Promise<UserProfile> {
    const bootstrap = await this.bootstrapSession(captchaToken);
    return bootstrap.profile;
  }

  async bootstrapSession(captchaToken?: string): Promise<BootstrapSessionResult> {
    logProfileService("info", "bootstrapSession.start", {
      hasCaptchaToken: hasCaptchaToken(captchaToken),
      hasSupabaseUrl: runtimeConfig.supabaseUrl.length > 0,
      hasSupabaseAnonKey: runtimeConfig.supabaseAnonKey.length > 0,
    });

    if (!runtimeConfig.supabaseUrl || !runtimeConfig.supabaseAnonKey) {
      logProfileService("error", "bootstrapSession.missingConfig", {
        hasSupabaseUrl: runtimeConfig.supabaseUrl.length > 0,
        hasSupabaseAnonKey: runtimeConfig.supabaseAnonKey.length > 0,
      });
      throw new BootstrapUserSafeError("missing-config");
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

    const sessionUser = sessionData.session?.user;
    logProfileService("info", "bootstrapSession.getSession.result", {
      hasSessionUser: Boolean(sessionUser),
      hasSessionError: Boolean(sessionError),
      sessionErrorMessage: sessionError?.message ?? null,
    });
    if (sessionUser) {
      const userIsAnonymous = isAnonymousSupabaseUser(sessionUser);
      let profile: UserProfile;
      try {
        profile = await this.ensureProfile(sessionUser.id, userIsAnonymous);
      } catch (error) {
        const profileMessage = getErrorMessage(error, "Could not load profile.");
        logProfileService("error", "bootstrapSession.ensureProfile.failed", {
          userId: sessionUser.id,
          isAnonymous: userIsAnonymous,
          errorMessage: profileMessage,
        });
        throw new BootstrapUserSafeError("profile-failure");
      }

      logProfileService("info", "bootstrapSession.completed.existingSession", {
        userId: sessionUser.id,
        isAnonymous: userIsAnonymous,
      });
      return {
        profile,
        isAnonymous: userIsAnonymous,
        sessionRepair: {
          attempts: 0,
          success: true,
          forcedReauthRequired: false,
          guidanceMessage: null,
          failureReason: null,
        },
      };
    }

    const repairResult = await this.repairSession();
    logProfileService("info", "bootstrapSession.repairSession.result", {
      attempts: repairResult.attempts,
      success: repairResult.success,
      forcedReauthRequired: repairResult.forcedReauthRequired,
      hasRecoveredUser: Boolean(repairResult.recoveredUser),
      failureReason: repairResult.failureReason,
      guidanceMessage: repairResult.guidanceMessage,
    });

    if (repairResult.success && repairResult.recoveredUser) {
      const userIsAnonymous = isAnonymousSupabaseUser(repairResult.recoveredUser);
      let profile: UserProfile;
      try {
        profile = await this.ensureProfile(repairResult.recoveredUser.id, userIsAnonymous);
      } catch (error) {
        const profileMessage = getErrorMessage(error, "Could not load profile.");
        logProfileService("error", "bootstrapSession.ensureProfile.failedAfterRepair", {
          userId: repairResult.recoveredUser.id,
          isAnonymous: userIsAnonymous,
          errorMessage: profileMessage,
        });
        throw new BootstrapUserSafeError("profile-failure");
      }

      logProfileService("info", "bootstrapSession.completed.repairedSession", {
        userId: repairResult.recoveredUser.id,
        isAnonymous: userIsAnonymous,
        attempts: repairResult.attempts,
      });
      return {
        profile,
        isAnonymous: userIsAnonymous,
        sessionRepair: {
          attempts: repairResult.attempts,
          success: true,
          forcedReauthRequired: false,
          guidanceMessage: null,
          failureReason: null,
        },
      };
    }

    const sessionErrorMessage = sessionError?.message ?? null;
    if (
      sessionErrorMessage &&
      !repairResult.forcedReauthRequired &&
      !isMissingSessionError(sessionErrorMessage) &&
      !isSessionRepairableError(sessionErrorMessage)
    ) {
      const effectiveFailureReason =
        repairResult.failureReason && repairResult.failureReason.length > 0
          ? repairResult.failureReason
          : sessionErrorMessage;

      logProfileService("error", "bootstrapSession.unrecoverableSessionError", {
        sessionErrorMessage,
        effectiveFailureReason,
      });
      throw new BootstrapUserSafeError(mapSessionFailureToUserSafeKind(effectiveFailureReason));
    }

    if (repairResult.failureReason && !isMissingSessionError(repairResult.failureReason) && !repairResult.forcedReauthRequired) {
      logProfileService("error", "bootstrapSession.repairFailure", {
        failureReason: repairResult.failureReason,
        attempts: repairResult.attempts,
      });
      throw new BootstrapUserSafeError(mapSessionFailureToUserSafeKind(repairResult.failureReason));
    }

    let anonymousSession: { profile: UserProfile };
    try {
      anonymousSession = await this.bootstrapAnonymousSession(captchaToken);
    } catch (error) {
      const signInFailureMessage = getErrorMessage(error, "Unable to initialize anonymous session.");
      logProfileService("error", "bootstrapSession.anonymousSignIn.failed", {
        hasCaptchaToken: hasCaptchaToken(captchaToken),
        errorMessage: signInFailureMessage,
      });

      if (error instanceof BootstrapUserSafeError) {
        throw error;
      }

      throw new BootstrapUserSafeError("anonymous-sign-in-failure");
    }

    logProfileService("info", "bootstrapSession.completed.anonymousSession", {
      attempts: repairResult.attempts,
      forcedReauthRequired: repairResult.forcedReauthRequired,
    });

    return {
      profile: anonymousSession.profile,
      isAnonymous: true,
      sessionRepair: {
        attempts: repairResult.attempts,
        success: repairResult.success,
        forcedReauthRequired: repairResult.forcedReauthRequired,
        guidanceMessage: repairResult.guidanceMessage,
        failureReason: repairResult.failureReason,
      },
    };
  }

  async repairSession(maxAttempts = DEFAULT_SESSION_REPAIR_ATTEMPTS): Promise<SessionRepairResult> {
    let attempts = 0;
    let failureReason: string | null = null;
    const boundedAttempts = Math.max(1, Math.min(maxAttempts, 5));

    logProfileService("info", "repairSession.start", {
      maxAttempts,
      boundedAttempts,
    });

    for (let index = 0; index < boundedAttempts; index += 1) {
      attempts += 1;
      const { data, error } = await supabase.auth.refreshSession();
      const refreshedUser = data.session?.user ?? data.user ?? null;

      if (refreshedUser) {
        logProfileService("info", "repairSession.attempt.success", {
          attempt: attempts,
          userId: refreshedUser.id,
        });
        return {
          attempts,
          success: true,
          forcedReauthRequired: false,
          guidanceMessage: null,
          failureReason: null,
          recoveredUser: refreshedUser,
        };
      }

      if (!error) {
        failureReason = "Auth session missing.";
        logProfileService("info", "repairSession.attempt.missingSession", {
          attempt: attempts,
        });
      } else {
        failureReason = error.message;
        logProfileService("warn", "repairSession.attempt.failed", {
          attempt: attempts,
          errorMessage: error.message,
          isMissingSessionError: isMissingSessionError(error.message),
          isSessionRepairableError: isSessionRepairableError(error.message),
        });
        if (isMissingSessionError(error.message)) {
          logProfileService("warn", "repairSession.completed.missingSession", {
            attempts,
            failureReason,
          });
          return {
            attempts,
            success: false,
            forcedReauthRequired: false,
            guidanceMessage: null,
            failureReason,
            recoveredUser: null,
          };
        }

        if (!isSessionRepairableError(error.message)) {
          logProfileService("error", "repairSession.completed.unrepairableError", {
            attempts,
            failureReason,
          });
          return {
            attempts,
            success: false,
            forcedReauthRequired: false,
            guidanceMessage: null,
            failureReason,
            recoveredUser: null,
          };
        }
      }

      if (index < boundedAttempts - 1) {
        logProfileService("info", "repairSession.retrying", {
          attempt: attempts,
          nextDelayMs: SESSION_REPAIR_RETRY_DELAY_MS * (index + 1),
        });
        await delay(SESSION_REPAIR_RETRY_DELAY_MS * (index + 1));
      }
    }

    const { data: fallbackSession } = await supabase.auth.getSession();
    const fallbackUser = fallbackSession.session?.user ?? null;
    if (fallbackUser) {
      logProfileService("info", "repairSession.fallbackSession.success", {
        attempts,
        userId: fallbackUser.id,
      });
      return {
        attempts,
        success: true,
        forcedReauthRequired: false,
        guidanceMessage: null,
        failureReason: null,
        recoveredUser: fallbackUser,
      };
    }

    const forcedReauthRequired = failureReason ? isLikelyInvalidTokenError(failureReason) : false;
    logProfileService("warn", "repairSession.completed.unresolved", {
      attempts,
      forcedReauthRequired,
      failureReason,
      guidanceMessage: forcedReauthRequired ? FORCED_REAUTH_GUIDANCE_MESSAGE : null,
    });
    return {
      attempts,
      success: false,
      forcedReauthRequired,
      guidanceMessage: forcedReauthRequired ? FORCED_REAUTH_GUIDANCE_MESSAGE : null,
      failureReason,
      recoveredUser: null,
    };
  }

  async refreshProfile(userId: string): Promise<UserProfile> {
    const { data: sessionData } = await supabase.auth.getSession();
    const userIsAnonymous = isAnonymousSupabaseUser(sessionData.session?.user);
    return this.ensureProfile(userId, userIsAnonymous);
  }

  async signInWithEmail(email: string, password: string, captchaToken?: string): Promise<UserProfile> {
    const trimmedEmail = email.trim().toLowerCase();
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "signInWithEmail.request.start", {
      hasPassword: password.length > 0,
      emailDomain: emailDomain ?? "unknown",
      captchaConfigured,
      captchaTokenStatus,
      hasCaptchaToken: hasResolvedCaptchaToken,
    });

    if (captchaConfigured) {
      logProfileService("info", "signInWithEmail.captcha.verify.request.start", {
        emailDomain: emailDomain ?? "unknown",
        captchaTokenStatus,
      });
      logProfileService("info", "signInWithEmail.captcha.verify.request.result", {
        emailDomain: emailDomain ?? "unknown",
        result:
          captchaTokenStatus === "received"
            ? "token-attached"
            : captchaTokenStatus === "invalid"
              ? "token-invalid"
              : "token-missing",
      });
    }

    const signInCredentials = resolvedCaptchaToken
      ? {
          email: trimmedEmail,
          password,
          options: { captchaToken: resolvedCaptchaToken },
        }
      : {
          email: trimmedEmail,
          password,
        };
    const { data, error } = await supabase.auth.signInWithPassword(signInCredentials);

    if (error || !data.user) {
      const signInFailureMessage = error?.message ?? "Unable to sign in.";
      const captchaFailure = isCaptchaRelatedError(signInFailureMessage);

      if (captchaFailure) {
        logProfileService("error", "signInWithEmail.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: signInFailureMessage,
        });
      }
      logProfileService("error", "signInWithEmail.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: signInFailureMessage,
      });
      throw new Error(signInFailureMessage);
    }

    logProfileService("info", "signInWithEmail.request.success", {
      userId: data.user.id,
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
    return this.ensureProfile(data.user.id, false);
  }

  async signUpWithEmail(email: string, password: string, captchaToken?: string): Promise<SignUpWithEmailResult> {
    const trimmedEmail = email.trim().toLowerCase();
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "signUpWithEmail.request.start", {
      hasPassword: password.length > 0,
      emailDomain: emailDomain ?? "unknown",
      captchaConfigured,
      captchaTokenStatus,
      hasCaptchaToken: hasResolvedCaptchaToken,
    });

    if (captchaConfigured) {
      logProfileService("info", "signUpWithEmail.captcha.verify.request.start", {
        emailDomain: emailDomain ?? "unknown",
        captchaTokenStatus,
      });
      logProfileService("info", "signUpWithEmail.captcha.verify.request.result", {
        emailDomain: emailDomain ?? "unknown",
        result:
          captchaTokenStatus === "received"
            ? "token-attached"
            : captchaTokenStatus === "invalid"
              ? "token-invalid"
              : "token-missing",
      });
    }

    const signUpCredentials = resolvedCaptchaToken
      ? {
          email: trimmedEmail,
          password,
          options: { captchaToken: resolvedCaptchaToken },
        }
      : {
          email: trimmedEmail,
          password,
        };
    const { data, error } = await supabase.auth.signUp(signUpCredentials);

    if (error || !data.user) {
      const signUpFailureMessage = error?.message ?? "Unable to create account.";
      const captchaFailure = isCaptchaRelatedError(signUpFailureMessage);

      if (captchaFailure) {
        logProfileService("error", "signUpWithEmail.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: signUpFailureMessage,
        });
      }
      logProfileService("error", "signUpWithEmail.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: signUpFailureMessage,
      });
      throw new Error(signUpFailureMessage);
    }

    if (isDuplicateEmailSignUpResponse(data.user, data.session)) {
      const identitiesCount = Array.isArray(data.user.identities) ? data.user.identities.length : 0;
      logProfileService("warn", "signUpWithEmail.request.duplicateEmail", {
        userId: data.user.id,
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        identitiesCount,
      });
      throw new Error(DUPLICATE_EMAIL_SIGN_UP_MESSAGE);
    }

    if (!data.session) {
      logProfileService("warn", "signUpWithEmail.request.emailConfirmationRequired", {
        userId: data.user.id,
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
      });
      return {
        status: "verification_required",
        email: trimmedEmail,
        userId: data.user.id,
        message: "Account created. Enter the code from your email to verify and continue.",
      };
    }

    logProfileService("info", "signUpWithEmail.request.success", {
      userId: data.user.id,
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
    return {
      status: "signed_in",
      profile: await this.ensureProfile(data.user.id, false),
    };
  }

  async verifyEmailCode(email: string, code: string, captchaToken?: string): Promise<UserProfile> {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedCode = code.trim();
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "verifyEmailCode.request.start", {
      emailDomain: emailDomain ?? "unknown",
      codeLength: trimmedCode.length,
      captchaConfigured,
      captchaTokenStatus,
      hasCaptchaToken: hasResolvedCaptchaToken,
    });

    const verifyParams: {
      email: string;
      token: string;
      type: "signup";
      options?: {
        captchaToken: string;
      };
    } = {
      email: trimmedEmail,
      token: trimmedCode,
      type: "signup",
    };

    if (resolvedCaptchaToken) {
      verifyParams.options = {
        captchaToken: resolvedCaptchaToken,
      };
    }

    const { data, error } = await supabase.auth.verifyOtp(verifyParams);
    if (error || !data.user) {
      const verifyFailureMessage = error?.message ?? "Unable to verify email code.";
      const captchaFailure = isCaptchaRelatedError(verifyFailureMessage);

      if (captchaFailure) {
        logProfileService("error", "verifyEmailCode.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: verifyFailureMessage,
        });
      }
      logProfileService("error", "verifyEmailCode.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: verifyFailureMessage,
      });
      throw new Error(verifyFailureMessage);
    }

    logProfileService("info", "verifyEmailCode.request.success", {
      userId: data.user.id,
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
    return this.ensureProfile(data.user.id, false);
  }

  async resendSignUpCode(email: string, captchaToken?: string): Promise<void> {
    const trimmedEmail = email.trim().toLowerCase();
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "resendSignUpCode.request.start", {
      emailDomain: emailDomain ?? "unknown",
      captchaConfigured,
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });

    const resendParams: {
      type: "signup";
      email: string;
      options?: {
        captchaToken: string;
      };
    } = {
      type: "signup",
      email: trimmedEmail,
    };
    if (resolvedCaptchaToken) {
      resendParams.options = {
        captchaToken: resolvedCaptchaToken,
      };
    }

    const { error } = await supabase.auth.resend(resendParams);
    if (error) {
      const resendFailureMessage = error.message || "Unable to resend verification code.";
      const captchaFailure = isCaptchaRelatedError(resendFailureMessage);
      if (captchaFailure) {
        logProfileService("error", "resendSignUpCode.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: resendFailureMessage,
        });
      }
      logProfileService("error", "resendSignUpCode.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: resendFailureMessage,
      });
      throw new Error(resendFailureMessage);
    }

    logProfileService("info", "resendSignUpCode.request.success", {
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
  }

  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
  }

  async deleteAccount(): Promise<void> {
    logProfileService("info", "deleteAccount.request.start", {
      mode: "account",
    });

    const { data, error } = await invokeEdgeFunction<{ deleted?: unknown; mode?: unknown }>("delete-account", {
      body: {
        mode: "account",
      },
    });
    if (error) {
      const mappedError = await mapFunctionError(error);
      logProfileService("error", "deleteAccount.request.failure", {
        mode: "account",
        errorMessage: mappedError.detail ?? mappedError.title,
        errorType: mappedError.type,
        status: mappedError.status,
      });
      throw new Error(mappedError.detail ?? mappedError.title);
    }

    const normalizedResponse = parseDeleteOperationResponse(data, "account");
    if (!normalizedResponse) {
      logProfileService("error", "deleteAccount.request.invalidResponse", {
        mode: "account",
      });
      throw new Error("Account deletion failed. Please try again.");
    }

    logProfileService("info", "deleteAccount.request.success", {
      mode: normalizedResponse.mode ?? "account",
    });
  }

  async deleteData(): Promise<void> {
    logProfileService("info", "deleteData.request.start", {
      mode: "data",
    });

    const { data, error } = await invokeEdgeFunction<{ deleted?: unknown; mode?: unknown }>("delete-account", {
      body: {
        mode: "data",
      },
    });
    if (error) {
      const mappedError = await mapFunctionError(error);
      logProfileService("error", "deleteData.request.failure", {
        mode: "data",
        errorMessage: mappedError.detail ?? mappedError.title,
        errorType: mappedError.type,
        status: mappedError.status,
      });
      throw new Error(mappedError.detail ?? mappedError.title);
    }

    const normalizedResponse = parseDeleteOperationResponse(data, "data");
    if (!normalizedResponse) {
      logProfileService("error", "deleteData.request.invalidResponse", {
        mode: "data",
      });
      throw new Error("Data deletion failed. Please try again.");
    }

    logProfileService("info", "deleteData.request.success", {
      mode: normalizedResponse.mode ?? "data",
    });
  }

  private async bootstrapAnonymousSession(captchaToken?: string): Promise<{ profile: UserProfile }> {
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    if (captchaConfigured) {
      logProfileService("info", "bootstrapAnonymousSession.captcha.verify.request.start", {
        captchaTokenStatus,
      });
      logProfileService("info", "bootstrapAnonymousSession.captcha.verify.request.result", {
        result:
          captchaTokenStatus === "received"
            ? "token-attached"
            : captchaTokenStatus === "invalid"
              ? "token-invalid"
              : "token-missing",
      });
    }

    const anonymousCredentials = resolvedCaptchaToken
      ? {
          options: { captchaToken: resolvedCaptchaToken },
        }
      : undefined;
    logProfileService("info", "bootstrapAnonymousSession.signIn.start", {
      hasCaptchaToken: captchaTokenStatus === "received",
      captchaTokenStatus,
    });

    const { data: signInData, error: signInError } = await supabase.auth.signInAnonymously(anonymousCredentials);
    if (signInError || !signInData.user) {
      const signInErrorMessage = signInError?.message ?? "Unable to initialize anonymous session.";
      if (isCaptchaRelatedError(signInErrorMessage)) {
        logProfileService("error", "bootstrapAnonymousSession.captcha.verify.request.failure", {
          captchaTokenStatus,
          errorMessage: signInErrorMessage,
        });
      }
      logProfileService("error", "bootstrapAnonymousSession.signIn.failed", {
        hasCaptchaToken: captchaTokenStatus === "received",
        captchaTokenStatus,
        errorMessage: signInErrorMessage,
      });

      if (isAnonymousProviderDisabled(signInErrorMessage)) {
        throw new BootstrapUserSafeError("anonymous-sign-in-failure");
      }

      if (isCaptchaRelatedError(signInErrorMessage)) {
        throw new BootstrapUserSafeError("captcha-failure");
      }

      throw new BootstrapUserSafeError("anonymous-sign-in-failure");
    }

    logProfileService("info", "bootstrapAnonymousSession.signIn.success", {
      userId: signInData.user.id,
      hasCaptchaToken: captchaTokenStatus === "received",
      captchaTokenStatus,
    });

    let profile: UserProfile;
    try {
      profile = await this.ensureProfile(signInData.user.id, true);
    } catch (error) {
      const profileErrorMessage = getErrorMessage(error, "Could not hydrate anonymous profile.");
      logProfileService("error", "bootstrapAnonymousSession.ensureProfile.failed", {
        userId: signInData.user.id,
        errorMessage: profileErrorMessage,
      });
      throw new BootstrapUserSafeError("profile-failure");
    }

    return { profile };
  }

  private async ensureProfile(userId: string, isAnonymousSession: boolean): Promise<UserProfile> {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .limit(1)
      .maybeSingle<ProfileRow>();

    if (error) {
      logProfileService("warn", "ensureProfile.query.failed", {
        userId,
        isAnonymousSession,
        errorCode: error.code ?? null,
        errorMessage: error.message,
      });
      if (isAnonymousSession && this.isAnonymousProfilePolicyError(error)) {
        logProfileService("info", "ensureProfile.fallback.default-profile", {
          userId,
          reason: "anonymous-profile-policy-error",
        });
        return this.buildAnonymousProfile(userId);
      }
      throw new Error(error.message);
    }

    if (data) {
      const profileWithQuota = isAnonymousSession ? data : await this.mergeWithUserQuota(userId, data);
      logProfileService("info", "ensureProfile.query.hit", {
        userId,
        isAnonymousSession,
      });
      return mapProfileRow(profileWithQuota);
    }

    if (isAnonymousSession) {
      logProfileService("info", "ensureProfile.fallback.default-profile", {
        userId,
        reason: "anonymous-profile-row-missing",
      });
      return this.buildAnonymousProfile(userId);
    }

    const { data: inserted, error: insertError } = await supabase
      .from("profiles")
      .insert({
        id: userId,
      })
      .select("*")
      .single<ProfileRow>();

    if (insertError || !inserted) {
      logProfileService("error", "ensureProfile.insert.failed", {
        userId,
        errorMessage: insertError?.message ?? "Could not create profile row.",
      });
      throw new Error(insertError?.message ?? "Could not create profile row.");
    }

    logProfileService("info", "ensureProfile.insert.success", {
      userId,
    });
    const insertedWithQuota = await this.mergeWithUserQuota(userId, inserted);
    return mapProfileRow(insertedWithQuota);
  }

  private isAnonymousProfilePolicyError(error: { code?: string; message: string }): boolean {
    const normalizedMessage = error.message.toLowerCase();
    return (
      error.code === "42501" ||
      normalizedMessage.includes("row-level security") ||
      normalizedMessage.includes("permission denied for table profiles")
    );
  }

  private buildAnonymousProfile(userId: string): UserProfile {
    return {
      id: userId,
      role: "user",
      planTier: "free",
      dailyCount: 0,
      dailyLimit: 0,
      dailyCharsUsed: 0,
      dailyCharLimit: 0,
      adRewardChars: 0,
      adRewardCounter: 0,
      lastResetAt: null,
      createdAt: null,
      updatedAt: null,
      trialGenerationsRemaining: 0,
      subscriptionCredits: 0,
      creditBalance: 0,
      isPremium: false,
      premiumExpiresAt: null,
      rewardedGrantCount: 0,
      quota: {
        charsUsedToday: 0,
        baseCharLimit: 0,
        adRewardChars: 0,
        totalBudgetChars: 0,
        remainingChars: 0,
        resetAt: null,
      },
      libraryItemCount: 0,
      preferredVoice: null,
      preferredPlaybackSpeed: 1,
      preferredAudioQuality: "standard",
    };
  }

  private async mergeWithUserQuota(userId: string, profile: ProfileRow): Promise<ProfileRow> {
    let upsertPermissionDenied = false;
    const { error: quotaUpsertError } = await supabase.from("user_quotas").upsert(
      {
        user_id: userId,
      },
      {
        onConflict: "user_id",
        ignoreDuplicates: true,
      }
    );

    if (quotaUpsertError) {
      if (isUserQuotaAccessDeniedError(quotaUpsertError)) {
        upsertPermissionDenied = true;
        logProfileService("warn", "ensureProfile.userQuota.upsert.permissionDenied", {
          userId,
          errorCode: quotaUpsertError.code ?? null,
          errorMessage: quotaUpsertError.message,
        });
      } else {
        logProfileService("warn", "ensureProfile.userQuota.upsert.failed", {
          userId,
          errorMessage: quotaUpsertError.message,
        });
        throw new Error(quotaUpsertError.message);
      }
    }

    const { data: quota, error: quotaError } = await supabase
      .from("user_quotas")
      .select(
        "user_id, daily_chars_used, daily_char_limit, ad_reward_chars, ad_reward_counter, last_reset_at, trial_generations_remaining, subscription_credits, credit_balance, rewarded_grant_count, created_at, updated_at"
      )
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle<UserQuotaRow>();

    if (quotaError) {
      if (isUserQuotaAccessDeniedError(quotaError)) {
        logProfileService("warn", "ensureProfile.userQuota.query.permissionDenied", {
          userId,
          errorCode: quotaError.code ?? null,
          errorMessage: quotaError.message,
          upsertPermissionDenied,
        });
        logProfileService("info", "ensureProfile.userQuota.fallback.profileOnly", {
          userId,
          reason: upsertPermissionDenied ? "upsert-and-query-permission-denied" : "query-permission-denied",
        });
        return profile;
      }
      logProfileService("warn", "ensureProfile.userQuota.query.failed", {
        userId,
        errorMessage: quotaError.message,
      });
      throw new Error(quotaError.message);
    }

    if (upsertPermissionDenied) {
      if (quota) {
        logProfileService("info", "ensureProfile.userQuota.query.recoveredAfterUpsertPermissionDenied", {
          userId,
        });
      } else {
        logProfileService("info", "ensureProfile.userQuota.fallback.profileOnly", {
          userId,
          reason: "quota-row-missing-after-upsert-permission-denied",
        });
      }
    }

    return mergeProfileWithQuota(profile, quota ?? null);
  }
}

