import { Link, Stack } from "expo-router";
import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, type AppPalette } from "@/src/theme";

export default function NotFoundScreen() {
  const colorScheme = useColorScheme();
  const palette = colors[colorScheme];
  const styles = useMemo(() => createStyles(palette), [palette]);

  return (
    <>
      <Stack.Screen options={{ title: "Not Found" }} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.body}>
          <Text style={styles.title} selectable>
            This route does not exist.
          </Text>

          <Link href="/" style={styles.link}>
            <Text style={styles.linkText}>Return to Generate</Text>
          </Link>
        </View>
      </ScrollView>
    </>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    container: {
      backgroundColor: palette.background,
      flex: 1,
    },
    contentContainer: {
      justifyContent: "center",
      minHeight: "100%",
    },
    body: {
      alignItems: "center",
      padding: 24,
    },
    link: {
      marginTop: 12,
      paddingVertical: 8,
    },
    linkText: {
      color: palette.accent,
      fontSize: 15,
      fontWeight: "600",
    },
    title: {
      color: palette.textPrimary,
      fontSize: 20,
      fontWeight: "700",
      textAlign: "center",
    },
  });
