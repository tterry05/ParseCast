/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  clearMocks: true,
  roots: ["<rootDir>/test"],
  testMatch: ["**/?(*.)+(test|spec).[tj]s?(x)"],
  setupFilesAfterEnv: ["<rootDir>/test/jest.setup.ts"],
  moduleNameMapper: {
    "^@/(.*)\\.(png|jpg|jpeg|gif|webp|svg)$": "<rootDir>/test/mocks/file-mock.ts",
    "\\.(png|jpg|jpeg|gif|webp|svg)$": "<rootDir>/test/mocks/file-mock.ts",
    "^@/(.*)$": "<rootDir>/$1",
     "^expo-file-system$": "<rootDir>/test/mocks/expo-file-system.ts",
     "^expo-crypto$": "<rootDir>/test/mocks/expo-crypto.ts",
     "^expo-audio$": "<rootDir>/test/mocks/expo-audio.ts",
     "^npm:@sentry/deno$": "<rootDir>/test/mocks/sentry-deno.ts",
     "^react-native-google-mobile-ads$": "<rootDir>/test/mocks/react-native-google-mobile-ads.ts",
     "^react-native-purchases$": "<rootDir>/test/mocks/react-native-purchases.ts",
   },
  collectCoverageFrom: [
    "src/**/*.{ts,tsx}",
    "app/**/*.{ts,tsx}",
    "supabase/functions/**/*.{ts,tsx}",
    "!**/*.d.ts",
    "!src/**/index.ts",
    "!**/types/**",
    "!**/supabase.generated.ts",
  ],
  coveragePathIgnorePatterns: ["<rootDir>/node_modules/", "<rootDir>/test/"],
};
