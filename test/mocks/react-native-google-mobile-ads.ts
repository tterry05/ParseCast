class MockInterstitialAd {
  static createForAdRequest(_unitId: string): MockInterstitialAd {
    return new MockInterstitialAd();
  }
}

const mobileAdsModule = {
  async initialize(): Promise<void> {
    return;
  },
};

const moduleDefault = () => mobileAdsModule;

export const InterstitialAd = MockInterstitialAd;
export default moduleDefault;
