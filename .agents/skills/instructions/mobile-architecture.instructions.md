---
applyTo: "app/**/*.ts,app/**/*.tsx,src/**/*.ts,src/**/*.tsx"
---

# Mobile App Architecture Instructions (ThreadCast)

- Enforce strict TypeScript boundaries; never use `any`.
- Keep business logic in `src/features/*`, shared primitives in `src/components/*`, and orchestration in route files.
- Use Expo Router conventions and maintain route structure from the product spec.
- Keep state in modular Zustand slices; avoid monolithic stores.
- Audio behavior must support background playback and lock-screen continuity via `expo-audio`.
- For URL processing, always canonicalize Reddit URLs before hashing/caching logic.
- Use clear loading/error states on all network-dependent UI paths.
