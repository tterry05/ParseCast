import { useCallback, useEffect, useMemo, useState } from "react";

import type { CaptchaVerificationResult } from "@/src/services";
import { CaptchaService, toUserFriendlyCaptchaErrorMessage } from "@/src/services";
import { createClientLogger } from "@/src/utils/client-logger";

export interface CaptchaGateState {
  enabled: boolean;
  pending: boolean;
  completed: boolean;
  token: string | null;
  errorMessage: string | null;
  startChallenge: () => boolean;
  clearError: () => void;
  handleVerify: (result: CaptchaVerificationResult) => void;
  handleFailure: (message: string) => void;
}

const captchaService = new CaptchaService();
const logger = createClientLogger("bootstrap-captcha-gate");
const CAPTCHA_UNAVAILABLE_MESSAGE = "Verification is temporarily unavailable. Please try again in a moment.";

export function useCaptchaGate(): CaptchaGateState {
  const captchaConfig = captchaService.validateConfig();
  const enabled = captchaService.isEnabled();
  const challengeEnabled = enabled && captchaConfig.valid;
  const [challengeRequested, setChallengeRequested] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(captchaConfig.message);

  const completed = !enabled || token !== null;
  const pending = challengeEnabled && challengeRequested && !completed;
  const hasToken = token !== null;

  useEffect(() => {
    logger.info("captcha-gate.initialized", {
      enabled,
      configValid: captchaConfig.valid,
      hasConfigMessage: Boolean(captchaConfig.message),
      hasToken,
    });
  }, [captchaConfig.message, captchaConfig.valid, enabled, hasToken]);

  useEffect(() => {
    logger.debug("captcha-gate.state.transition", {
      enabled,
      challengeEnabled,
      challengeRequested,
      pending,
      completed,
      hasToken,
    });
  }, [challengeEnabled, challengeRequested, completed, enabled, hasToken, pending]);

  const startChallenge = useCallback((): boolean => {
    if (!enabled || !captchaConfig.valid) {
      logger.warn("captcha-gate.challenge.blocked", {
        reason: !enabled ? "captcha-disabled" : "captcha-config-invalid",
      });
      setErrorMessage(captchaConfig.message ?? CAPTCHA_UNAVAILABLE_MESSAGE);
      return false;
    }

    logger.info("captcha-gate.challenge.requested");
    setChallengeRequested(true);
    setErrorMessage(null);
    return true;
  }, [captchaConfig.message, captchaConfig.valid, enabled]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const handleVerify = useCallback((result: CaptchaVerificationResult) => {
    const nextToken = result.token.trim();
    if (nextToken.length === 0) {
      logger.warn("captcha-gate.verify.empty-token");
      setErrorMessage("Verification finished, but we couldn't confirm it. Please try again.");
      return;
    }

    logger.info("captcha-gate.verify.success", {
      hasToken: true,
      tokenLength: nextToken.length,
    });
    setToken(nextToken);
    setErrorMessage(null);
  }, []);

  const handleFailure = useCallback((message: string) => {
    const normalized = message.trim();
    logger.warn("captcha-gate.verify.failure", {
      message: normalized.length > 0 ? normalized : null,
      challengeRequested,
      pending,
    });
    setErrorMessage(toUserFriendlyCaptchaErrorMessage(normalized));
    setChallengeRequested(false);
  }, [challengeRequested, pending]);

  return useMemo(
    () => ({
      enabled,
      pending,
      completed,
      token,
      errorMessage,
      startChallenge,
      clearError,
      handleVerify,
      handleFailure,
    }),
    [clearError, completed, enabled, errorMessage, handleFailure, handleVerify, pending, startChallenge, token]
  );
}
