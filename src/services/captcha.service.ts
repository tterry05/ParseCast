import { runtimeConfig } from "@/src/config/runtime";
import { createClientLogger } from "@/src/utils/client-logger";

export interface CaptchaVerificationResult {
  token: string;
}

export interface ICaptchaService {
  isEnabled(): boolean;
  validateConfig(): { valid: boolean; message: string | null };
}

const logger = createClientLogger("captcha-service");
const CAPTCHA_UNAVAILABLE_MESSAGE = "Verification is temporarily unavailable. Please try again in a moment.";
const CAPTCHA_GENERIC_FAILURE_MESSAGE = "Verification failed. Please try again.";
const CAPTCHA_RESTART_MESSAGE =
  "We couldn't complete verification. Please close and reopen ParseCast, then try again.";
const CAPTCHA_CLOSED_MESSAGE = "Verification was closed before it finished. Please try again.";
const CAPTCHA_EXPIRED_MESSAGE = "Verification expired. Please try again.";

export function isCaptchaInitializationFailureMessage(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (normalized.length === 0) {
    return false;
  }

  if (normalized.includes("unable to init app captcha verification process failed")) {
    return true;
  }

  if (normalized.includes("captcha verification process failed")) {
    return true;
  }

  return normalized.includes("captcha") && normalized.includes("verification") && normalized.includes("failed");
}

export function toUserFriendlyCaptchaErrorMessage(codeOrMessage: string): string {
  const normalized = codeOrMessage.trim().toLowerCase();
  if (normalized.length === 0) {
    return CAPTCHA_GENERIC_FAILURE_MESSAGE;
  }

  if (normalized === "challenge-closed" || normalized === "cancel") {
    return CAPTCHA_CLOSED_MESSAGE;
  }

  if (normalized === "challenge-expired") {
    return CAPTCHA_EXPIRED_MESSAGE;
  }

  if (isCaptchaInitializationFailureMessage(normalized)) {
    return CAPTCHA_RESTART_MESSAGE;
  }

  return CAPTCHA_GENERIC_FAILURE_MESSAGE;
}

export class CaptchaService implements ICaptchaService {
  isEnabled(): boolean {
    const enabled = runtimeConfig.hcaptchaSiteKey.trim().length > 0;
    logger.debug("captcha.enabled.check", { enabled });
    return enabled;
  }

  validateConfig(): { valid: boolean; message: string | null } {
    const siteKey = runtimeConfig.hcaptchaSiteKey.trim();
    if (siteKey.length === 0) {
      logger.info("captcha.config.disabled");
      return { valid: true, message: null };
    }

    const baseUrl = runtimeConfig.hcaptchaBaseUrl.trim();
    if (baseUrl.length === 0) {
      logger.info("captcha.config.valid", { hasBaseUrlOverride: false });
      return { valid: true, message: null };
    }

    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== "https:") {
        logger.warn("captcha.config.invalid-base-url", {
          reason: "non-https",
          protocol: parsed.protocol,
        });
        return {
          valid: false,
          message: CAPTCHA_UNAVAILABLE_MESSAGE,
        };
      }

      logger.info("captcha.config.valid", { hasBaseUrlOverride: true });
      return { valid: true, message: null };
    } catch (error) {
      logger.error("captcha.config.invalid-base-url", error, {
        hasBaseUrlOverride: true,
      });
      return {
        valid: false,
        message: CAPTCHA_UNAVAILABLE_MESSAGE,
      };
    }
  }
}
