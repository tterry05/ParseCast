import { useEffect } from "react";
import { router } from "expo-router";
import { View } from "react-native";

/**
 * This is a dummy screen for the report tab.
 * The actual navigation to the report issue modal is handled
 * in the tab layout via the tabPress listener.
 * This file exists so Expo Router recognizes "report" as a valid route.
 */
export default function ReportTabDummy() {
  useEffect(() => {
    // This should never be reached due to href: null in tab configuration
    router.push("/(modals)/report-issue?source=nav" as never);
  }, []);

  return <View />;
}
