import type { ExpoConfig } from "expo/config";

type AppJson = {
  expo: ExpoConfig;
};

const appJson = require("./app.json") as AppJson;

const TEST_ADMOB_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const TEST_ADMOB_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";

const androidAppId = process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID ?? TEST_ADMOB_ANDROID_APP_ID;
const iosAppId = process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID ?? TEST_ADMOB_IOS_APP_ID;

const plugins = (appJson.expo.plugins ?? []).map((plugin) => {
  if (Array.isArray(plugin) && plugin[0] === "react-native-google-mobile-ads") {
    const pluginOptions = plugin[1];
    const normalizedOptions =
      pluginOptions !== null && typeof pluginOptions === "object" && !Array.isArray(pluginOptions)
        ? pluginOptions
        : {};

    return [
      "react-native-google-mobile-ads",
      {
        ...normalizedOptions,
        androidAppId,
        iosAppId,
      },
    ];
  }

  return plugin;
});

const config: ExpoConfig = {
  ...appJson.expo,
  plugins,
};

export default config;
