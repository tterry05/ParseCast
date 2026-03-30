import { runtimeConfig } from "@/src/config/runtime";

export interface CaptchaVerificationResult {
  token: string;
}

export interface ICaptchaService {
  isEnabled(): boolean;
}

export class CaptchaService implements ICaptchaService {
  isEnabled(): boolean {
    return runtimeConfig.hcaptchaSiteKey.trim().length > 0;
  }
}
