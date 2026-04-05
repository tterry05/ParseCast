# ParseCast: Go-Live Guide & Final Setup

> **Prerequisites & Assumptions**
> - All features and bug fixes from `docs/storys/FinalPhase` are **100% complete**.
> - **Terms of Service (TOS)** and **Privacy Policy** are already hosted and accessible via the web project.
> - You have active accounts for **Google Play Developer Console**, **AdMob**, **RevenueCat**, and **Expo (EAS)**.

This document outlines the exact steps you need to take to transition ParseCast from a codebase to a live, monetized app on the Google Play Store.

---

## Phase 1: AdMob Configuration (Get your IDs ready)
*You need your AdMob App IDs before generating the final production build.*

### 1. Create the App in AdMob
1. Log into your [AdMob Dashboard](https://apps.admob.com/).
2. Click **Apps** > **Add App**.
3. Select **Android**.
4. When asked if the app is listed on a supported app store, choose **No** (you will link it later after it's published).
5. Name the app: `ParseCast`.
6. Click **Add App**.
7. **Important:** Copy the generated **App ID** (looks like `ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy`). You will need this for the `.env` file before building.

### 2. Create Ad Units
1. Inside the ParseCast app dashboard in AdMob, go to **Ad units**.
2. Click **Add ad unit**.
3. Select the ad formats you are using in the app (e.g., **Banner**, **Interstitial**, or **Rewarded**).
4. Name the ad unit (e.g., `ParseCast Android Banner`).
5. **Important:** Copy the **Ad unit ID** (looks like `ca-app-pub-xxxxxxxxxxxxxxxx/zzzzzzzzzz`).

### 3. Setup app-ads.txt (Required for monetization)
1. In AdMob, go to **Apps** > **View all apps** > **app-ads.txt**.
2. AdMob will provide a snippet of text.
3. Add this text to a file named `app-ads.txt` and host it at the root of your developer website (e.g., `yourwebsite.com/app-ads.txt`).
4. Ensure your developer website URL is added to the Google Play Console store listing (done in Phase 3).

---

## Phase 2: RevenueCat Configuration
*Configure your in-app products and link them to Google Play.*

### 1. Create the App in RevenueCat
1. Log into [RevenueCat](https://app.revenuecat.com/).
2. Create a new Project named `ParseCast`.
3. Add a new App to the project. Select **Android (Play Store)**.
4. Set the App package name to exactly what is in `app.json`: `com.parsecast.app`.

### 2. Configure Service Credentials
1. You will need a **Service Account JSON** from Google Cloud Console with financial permissions.
2. In Google Play Console, link your Google Cloud Project.
3. Follow RevenueCat's [Google Play setup guide](https://www.revenuecat.com/docs/creating-play-service-credentials) to upload the Service Account JSON to the RevenueCat dashboard. This allows RevenueCat to verify purchases.

### 3. Setup Entitlements and Products
1. In RevenueCat, go to **Entitlements**. Create an entitlement named `Premium` (or whatever your premium tier is called).
2. Go to **Products**. You will need to add the exact Product IDs you create in Google Play Console (e.g., `parsecast_premium_monthly`). *You will create these Play Console products in Phase 3.*
3. Go to **Offerings**. Create an offering (e.g., `default`), attach the Product, and link it to the Entitlement.

---

## Phase 3: Google Play Developer Console Setup
*Prepare the store listing and get ready to receive the build.*

### 1. Create the App
1. Log into [Google Play Console](https://play.google.com/console).
2. Click **Create app**.
3. Name: `ParseCast`. Default language: English. App or game: **App**. Free or paid: **Free**.
4. Accept Developer Program policies and US export laws. Click **Create app**.

### 2. Store Listing & Policies
Navigate through the left menu to complete the required forms:
1. **Store settings:** Set category (e.g., News & Magazines or Entertainment) and provide your developer contact email and website (where `app-ads.txt` is hosted).
2. **Main store listing:** Upload the 512x512 icon, 1024x500 feature graphic, and screenshots. Add your Short and Full descriptions.
3. **App content (Crucial Step):**
   - **Privacy Policy:** Paste the URL from your web project.
   - **Ads:** Declare that the app contains ads.
   - **App access:** If login is required to test features, provide test account credentials.
   - **Content rating:** Fill out the questionnaire to get your rating.
   - **Target audience:** Select the appropriate age groups.
   - **Data safety:** Declare what data you collect (Auth emails, audio listening habits, etc.) and specify that data is encrypted in transit and users can request account deletion (handled by the self-serve deletion feature from FinalPhase).

### 3. Create In-App Products (Subscriptions)
1. Go to **Monetize** > **Products** > **Subscriptions**.
2. Create the subscription products (e.g., `parsecast_premium_monthly`).
3. *Note: You must upload an APK/AAB first before Play Console lets you fully activate these products. See Phase 4.*
4. Once created, take these exact IDs back to RevenueCat and add them to your RevenueCat Products.

---

## Phase 4: Building the AAB/APK via EAS
*Generating the final artifacts using Expo Application Services.*

### 1. Prepare Environment Variables
Make sure your production environment variables are set in your EAS project dashboard (Expo website) or locally in a `.env` file that EAS reads.
CRITICAL variables for production:
- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` (from Phase 1)
- `EXPO_PUBLIC_REVENUECAT_PUBLIC_KEY` (from RevenueCat App settings)
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

### 2. Generate the Production AAB (For Google Play)
The `.aab` (Android App Bundle) is the required format for publishing to the Play Store.

Run this command in your terminal:
```bash
eas build --platform android --profile production
```
*(If prompted, log into your Expo account. EAS will handle the Android Keystore generation automatically—let it generate a new one if this is your first time).*

### 3. (Optional) Generate an APK for Local/Manual Testing
If you want to install the final build directly on your phone without going through the Play Store:
```bash
eas build --platform android --profile preview
```
*(Note: Based on your `eas.json`, the `preview` profile builds an APK instead of an AAB).*

### 4. Download the Artifact
Once the build is complete, Expo will provide a download link. Download the `.aab` (or `.apk`) file to your computer.

---

## Phase 5: Upload, Link, and Publish

### 1. Upload to Play Console (Internal Testing first)
1. In Google Play Console, go to **Testing** > **Internal testing**.
2. Click **Create new release**.
3. Upload the `.aab` file you downloaded from EAS.
4. Add release notes.
5. Save and roll out the release.
*At this point, Google Play knows about your app's code, allowing you to finalize Subscriptions in the dashboard.*

### 2. Finalize Links
- **RevenueCat:** Ensure the Play Console products are fully active and correctly mapped in RevenueCat. Test a purchase using a test account on the Internal Testing track.
- **AdMob:** Once the app is published and visible on the Play Store, go back to AdMob > **Apps** > **App settings** > **App store details** and link your AdMob app to the live Google Play Store listing. This is required for ads to serve reliably.

### 3. Production Rollout
1. Once internal testing is verified (no crashes, ads show, purchases work), go to **Release** > **Production**.
2. Promote the release from Internal Testing to Production.
3. Submit for review! Google typically takes 1-7 days to review a new app.
