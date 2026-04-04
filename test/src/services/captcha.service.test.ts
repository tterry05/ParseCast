import { jest } from "@jest/globals";

interface RuntimeConfigMock {
  hcaptchaSiteKey: string;
  hcaptchaBaseUrl: string;
}

function mockRuntimeConfig(overrides: Partial<RuntimeConfigMock> = {}): void {
  const runtimeConfig: RuntimeConfigMock = {
    hcaptchaSiteKey: "",
    hcaptchaBaseUrl: "",
    ...overrides,
  };

  jest.doMock("@/src/config/runtime", () => ({ runtimeConfig }));
}

type CaptchaServiceModule = typeof import("@/src/services/captcha.service");

function loadCaptchaService(): CaptchaServiceModule {
  return require("@/src/services/captcha.service") as CaptchaServiceModule;
}

describe("captcha.service", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it("is enabled when hCaptcha site key is configured", () => {
    mockRuntimeConfig({ hcaptchaSiteKey: "site-key" });
    const module = loadCaptchaService();
    const service = new module.CaptchaService();

    expect(service.isEnabled()).toBe(true);
  });

  it("is disabled when hCaptcha site key is empty", () => {
    mockRuntimeConfig({ hcaptchaSiteKey: "  " });
    const module = loadCaptchaService();
    const service = new module.CaptchaService();

    expect(service.isEnabled()).toBe(false);
  });

  it("detects captcha initialization failure wording", () => {
    mockRuntimeConfig();
    const module = loadCaptchaService();

    expect(module.isCaptchaInitializationFailureMessage("unable to init app captcha verification process failed")).toBe(
      true
    );
  });

  it("maps init failure message to restart guidance", () => {
    mockRuntimeConfig();
    const module = loadCaptchaService();

    expect(module.toUserFriendlyCaptchaErrorMessage("unable to init app captcha verification process failed")).toBe(
      "We couldn't complete verification. Please close and reopen ParseCast, then try again."
    );
  });

  it("maps challenge closed message to retry guidance", () => {
    mockRuntimeConfig();
    const module = loadCaptchaService();

    expect(module.toUserFriendlyCaptchaErrorMessage("challenge-closed")).toBe(
      "Verification was closed before it finished. Please try again."
    );
  });

  it("fails validation when captcha base url is non-https", () => {
    mockRuntimeConfig({
      hcaptchaSiteKey: "site-key",
      hcaptchaBaseUrl: "http://example.com",
    });
    const module = loadCaptchaService();
    const service = new module.CaptchaService();

    expect(service.validateConfig()).toEqual({
      valid: false,
      message: "Verification is temporarily unavailable. Please try again in a moment.",
    });
  });

  it("normalizes base url by prepending https:// if protocol is missing", () => {
    mockRuntimeConfig({
      hcaptchaSiteKey: "site-key",
      hcaptchaBaseUrl: "hcaptcha.com",
    });
    const module = loadCaptchaService();
    const service = new module.CaptchaService();

    expect(service.validateConfig()).toEqual({
      valid: true,
      message: null,
    });
  });
});
