import { useCallback, useMemo, useState } from "react";

import type { CaptchaVerificationResult } from "@/src/services";
import { CaptchaService } from "@/src/services";

export interface CaptchaGateState {
  enabled: boolean;
  pending: boolean;
  completed: boolean;
  token: string | null;
  errorMessage: string | null;
  startChallenge: () => void;
  clearError: () => void;
  handleVerify: (result: CaptchaVerificationResult) => void;
  handleFailure: (message: string) => void;
}

const captchaService = new CaptchaService();

export function useCaptchaGate(): CaptchaGateState {
  const enabled = captchaService.isEnabled();
  const [challengeRequested, setChallengeRequested] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const completed = !enabled || token !== null;
  const pending = enabled && challengeRequested && !completed;

  const startChallenge = useCallback(() => {
    setChallengeRequested(true);
    setErrorMessage(null);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const handleVerify = useCallback((result: CaptchaVerificationResult) => {
    const nextToken = result.token.trim();
    if (nextToken.length === 0) {
      setErrorMessage("hCaptcha verification succeeded but no token was returned. Please try again.");
      return;
    }

    setToken(nextToken);
    setErrorMessage(null);
  }, []);

  const handleFailure = useCallback((message: string) => {
    const normalized = message.trim();
    setErrorMessage(normalized.length > 0 ? normalized : "Captcha verification failed. Please try again.");
    setChallengeRequested(false);
  }, []);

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
