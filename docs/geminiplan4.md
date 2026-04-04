# Agent 4 Plan: Access Control & Voice Settings UI

This plan implements correct access control for pro features and clarifies the voice settings UI.

## Tasks:
1. **Admin Pro Features:** 
   - File: `src/store/userSlice.ts`, auth services, or premium feature wrappers.
   - Action: Update the user authorization logic so that any user with an 'admin' role automatically gets access to pro features (like podcast mode).
2. **Voice Access Control:** 
   - File: `app/(tabs)/settings.tsx` or wherever voice selection is handled.
   - Action: Enforce voice access limits so that standard users can only select the "Puck" voice. Other voices should be disabled or locked if the user is not pro/admin.
3. **Voice UI Clarity:** 
   - File: Voice Selection screen / settings UI.
   - Action: Update the Voice Selection screen to make it EXTREMELY clear that these settings are only for GENERATING new episodes, and do not affect listening to already-generated episodes (unless they filter for it).
