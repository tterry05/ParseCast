import { Link, Stack } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors } from "@/src/theme";

export default function NotFoundScreen() {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];

  return (
    <>
      <Stack.Screen options={{ title: "Not Found" }} />
      <View style={[styles.container, { backgroundColor: palette.background }]}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>This route does not exist.</Text>

        <Link href="/" style={styles.link}>
          <Text style={[styles.linkText, { color: palette.accent }]}>Return to Generate</Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  link: {
    marginTop: 12,
    paddingVertical: 8,
  },
  linkText: {
    fontSize: 15,
    fontWeight: "600",
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
});
