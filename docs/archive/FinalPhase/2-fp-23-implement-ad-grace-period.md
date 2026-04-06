# FP-23: Implement Ad Grace Period (Initial & Signup)

## Problem
Currently, users may see ads immediately upon using the app. To improve the initial user experience and incentivize account creation, we want to provide a grace period where no ads are shown. Additionally, we need to ensure this grace period cannot be reset by simply reinstalling the app.

## Proposed Solution
Implement a two-stage ad grace period tracked by device:
1.  **Initial Grace Period**: Users receive 24 hours of ad-free usage starting from the moment they first open the app on a specific device.
2.  **Signup Bonus**: Upon signing up and creating an account, users receive an additional 24 hours of ad-free usage.
3.  **Persistence**: The "first seen" timestamp and "signup" timestamp for a device must be tracked to prevent resetting the grace period via app reinstallation.

## Implementation Details

### Device Tracking
- Use the existing `anonymous-device-id` to identify the device.
- To ensure persistence across reinstalls, the backend should store the `first_seen_at` timestamp for each `anonymous_device_id`.
- When a device ID is first generated or sent to the backend, the backend should record the timestamp if it doesn't already exist.

### Ad Eligibility Logic
- Extend `ads.service.ts` or create a new `AdEligibilityService` to check if the current user/device is within a grace period.
- Logic should check:
    - Is it less than 24 hours since `first_seen_at` for this device?
    - Is the user signed in, and if so, is it less than 24 hours since their `created_at` (or a specific `signup_grace_period_ends_at` timestamp)?
    - Does the user have a Premium subscription? (Existing logic).

### Backend Changes
- Update the `anonymous_devices` table (or similar) to track `first_seen_at`.
- Update the `profiles` table to track `signup_grace_period_ends_at` or use `created_at`.
- Ensure the `record-play` or initial bootstrap edge functions handle the timestamp recording.

## Acceptance Criteria
- [ ] New users do not see ads for the first 24 hours after initial app launch.
- [ ] Users who sign up receive an additional 24 hours of ad-free usage (total 48 hours if they sign up immediately).
- [ ] Reinstalling the app does not reset the 24-hour initial grace period (requires backend-backed device tracking).
- [ ] Ads resume automatically after the grace periods expire.
- [ ] Premium users continue to see no ads regardless of grace periods.

## Live Session Logs
- (Pending)
