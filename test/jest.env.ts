const testEnvDefaults: Record<string, string> = {
  EXPO_PUBLIC_SUPABASE_URL: "https://parsecast-test.supabase.co",
  EXPO_PUBLIC_SUPABASE_ANON_KEY: "parsecast-test-anon-key",
};

for (const [key, value] of Object.entries(testEnvDefaults)) {
  if (typeof process.env[key] === "undefined") {
    process.env[key] = value;
  }
}
