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
});
