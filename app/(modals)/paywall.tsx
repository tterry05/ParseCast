import type { CustomerInfo } from "react-native-purchases";
import type { Href } from "expo-router";
import { Stack, router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColorScheme } from "@/src/hooks/useColorScheme";
import { ProfileService } from "@/src/services";
import {
  RevenueCatService,
  getRevenueCatApiKey,
  hasRevenueCatKey,
  type RevenueCatCurrentOffering,
  type RevenueCatOfferingPackage,
} from "@/src/services/monetization";
import { useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

const revenueCatService = new RevenueCatService();
const profileService = new ProfileService();
const TERMS_ROUTE: Href = "/terms-and-conditions";
const PRIVACY_ROUTE: Href = "/privacy-policy";
const PREMIUM_ENTITLEMENT_IDS = ["pro_access", "premium"];
const CREDIT_PACK_IDENTIFIERS = ["postcast_credits_5", "postcast_credits_10"];

function resolveRevenueCatPlatform(): "ios" | "android" {
  return Platform.OS === "ios" ? "ios" : "android";
}

function normalizePackageIdentifier(value: string): string {
  return value.trim().toLowerCase();
}

function isPremiumPackage(packageItem: RevenueCatOfferingPackage): boolean {
  const packageId = normalizePackageIdentifier(packageItem.packageIdentifier);
  const productId = normalizePackageIdentifier(packageItem.productIdentifier);
  const title = packageItem.revenueCatPackage.product.title.toLowerCase();
  const description = packageItem.revenueCatPackage.product.description.toLowerCase();
  const combined = `${packageId} ${productId} ${title} ${description}`;

  if (combined.includes("credit")) {
    return false;
  }

  const hasPremiumKeyword =
    combined.includes("premium") ||
    combined.includes("pro") ||
    combined.includes("subscription") ||
    combined.includes("monthly");
  if (hasPremiumKeyword) {
    return true;
  }

  return !isCredits5Package(packageItem.packageIdentifier) && !isCredits10Package(packageItem.packageIdentifier);
}

function isCredits5Package(identifier: string): boolean {
  const normalized = normalizePackageIdentifier(identifier);
  return normalized === "postcast_credits_5" || normalized.endsWith("_credits_5") || normalized.endsWith(".credits.5");
}

function isCredits10Package(identifier: string): boolean {
  const normalized = normalizePackageIdentifier(identifier);
  return normalized === "postcast_credits_10" || normalized.endsWith("_credits_10") || normalized.endsWith(".credits.10");
}

function isCreditPackage(identifier: string): boolean {
  const normalized = normalizePackageIdentifier(identifier);
  if (isCredits5Package(normalized) || isCredits10Package(normalized)) {
    return true;
  }

  return CREDIT_PACK_IDENTIFIERS.some((target) => normalized === target || normalized.includes("credit"));
}

function getGenerationTierCount(packageItem: RevenueCatOfferingPackage): number | null {
  const fields = [
    packageItem.packageIdentifier,
    packageItem.productIdentifier,
    packageItem.revenueCatPackage.product.title,
    packageItem.revenueCatPackage.product.description,
  ];

  for (const field of fields) {
    const lower = field.toLowerCase();
    if (lower.includes("100")) {
      return 100;
    }
    if (lower.includes("25")) {
      return 25;
    }
  }

  return null;
}

function isPurchaseCancelled(error: unknown): boolean {
  if (error && typeof error === "object" && "userCancelled" in error) {
    return (error as { userCancelled?: unknown }).userCancelled === true;
  }

  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return message.includes("cancelled") || message.includes("canceled");
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim().length > 0) {
      return message;
    }
  }

  return fallback;
}

export default function PaywallModalScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const monetization = useUserStore((state) => state.monetization);
  const setMonetizationState = useUserStore((state) => state.setMonetizationState);
  const setProfile = useUserStore((state) => state.setProfile);

  const [offering, setOffering] = useState<RevenueCatCurrentOffering | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [purchasePackageId, setPurchasePackageId] = useState<string | null>(null);
  const [restoringPurchases, setRestoringPurchases] = useState(false);

  const packages = offering?.packages ?? [];
  const premiumPackages = useMemo(
    () => packages.filter((pkg) => isPremiumPackage(pkg)),
    [packages]
  );
  const premiumTierPackages = useMemo(() => {
    const withTier = premiumPackages
      .map((pkg) => ({
        pkg,
        tierCount: getGenerationTierCount(pkg),
      }))
      .filter((entry) => entry.tierCount === 25 || entry.tierCount === 100)
      .sort((a, b) => Number(a.tierCount) - Number(b.tierCount));

    return withTier;
  }, [premiumPackages]);
  const primaryPremiumPackage = premiumTierPackages[0]?.pkg ?? premiumPackages[0] ?? null;

  const credits5Package = useMemo(
    () => packages.find((pkg) => isCredits5Package(pkg.packageIdentifier)) ?? null,
    [packages]
  );
  const credits10Package = useMemo(
    () => packages.find((pkg) => isCredits10Package(pkg.packageIdentifier)) ?? null,
    [packages]
  );
  const additionalCreditPackages = useMemo(
    () =>
      packages.filter((pkg) => {
        if (!isCreditPackage(pkg.packageIdentifier)) {
          return false;
        }

        return pkg.packageIdentifier !== credits5Package?.packageIdentifier && pkg.packageIdentifier !== credits10Package?.packageIdentifier;
      }),
    [credits10Package?.packageIdentifier, credits5Package?.packageIdentifier, packages]
  );

  const premiumTierSummary = useMemo(() => {
    const lines = premiumTierPackages.map(({ pkg, tierCount }) => ({
      key: pkg.packageIdentifier,
      text: `${pkg.localizedPrice}/mo • ${tierCount} episodes/month`,
    }));

    if (lines.length > 0) {
      return lines;
    }

    if (primaryPremiumPackage) {
      return [{ key: primaryPremiumPackage.packageIdentifier, text: `${primaryPremiumPackage.localizedPrice}/mo` }];
    }

    return [];
  }, [premiumTierPackages, primaryPremiumPackage]);

  const refreshMonetizationState = useCallback(
    async (customerInfo: CustomerInfo) => {
      const hasPremiumEntitlement = PREMIUM_ENTITLEMENT_IDS.some(
        (entitlementId) => Boolean(customerInfo.entitlements.active[entitlementId])
      );

      setMonetizationState({
        ...monetization,
        planTier: hasPremiumEntitlement ? "pro" : monetization.planTier,
        entitlements: {
          ...monetization.entitlements,
          proAccess: hasPremiumEntitlement ? "active" : monetization.entitlements.proAccess,
        },
      });

      if (!userId) {
        return;
      }

      try {
        const refreshedProfile = await profileService.refreshProfile(userId);
        setProfile(refreshedProfile);
      } catch {
        // Keep optimistic entitlement update even if profile sync is delayed.
      }
    },
    [monetization, setMonetizationState, setProfile, userId]
  );

  const loadPaywall = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    const platform = resolveRevenueCatPlatform();
    if (!hasRevenueCatKey(platform)) {
      setErrorMessage("Membership purchases are not available in this build yet.");
      setLoading(false);
      return;
    }

    try {
      await revenueCatService.configure(getRevenueCatApiKey(platform));
      if (userId && !isAnonymous) {
        await revenueCatService.bindUser(userId);
      }
      const nextOffering = await revenueCatService.getCurrentOffering();
      setOffering(nextOffering);
      if (nextOffering.packages.length === 0) {
        setErrorMessage("No purchase options are currently available. Please try again shortly.");
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error, "Unable to load purchase options right now."));
    } finally {
      setLoading(false);
    }
  }, [isAnonymous, userId]);

  useEffect(() => {
    void loadPaywall();
  }, [loadPaywall]);

  const handlePurchase = useCallback(
    async (targetPackage: RevenueCatOfferingPackage | null) => {
      if (!targetPackage || restoringPurchases || purchasePackageId !== null) {
        return;
      }

      setErrorMessage(null);
      setPurchasePackageId(targetPackage.packageIdentifier);
      try {
        const result = await revenueCatService.purchasePackage(targetPackage.revenueCatPackage);
        await refreshMonetizationState(result.customerInfo);
        router.back();
      } catch (error) {
        if (!isPurchaseCancelled(error)) {
          setErrorMessage(getErrorMessage(error, "Purchase failed. Please try again."));
        }
      } finally {
        setPurchasePackageId(null);
      }
    },
    [purchasePackageId, refreshMonetizationState, restoringPurchases]
  );

  const handleRestore = useCallback(async () => {
    if (restoringPurchases || purchasePackageId !== null) {
      return;
    }

    setErrorMessage(null);
    setRestoringPurchases(true);
    try {
      const customerInfo = await revenueCatService.restorePurchases();
      await refreshMonetizationState(customerInfo);
      router.back();
    } catch (error) {
      setErrorMessage(getErrorMessage(error, "Restore failed. Please try again."));
    } finally {
      setRestoringPurchases(false);
    }
  }, [purchasePackageId, refreshMonetizationState, restoringPurchases]);

  const premiumCtaLabel = primaryPremiumPackage
    ? `Start Premium — ${primaryPremiumPackage.localizedPrice}`
    : "Premium unavailable";
  const isPurchasingPremium =
    purchasePackageId !== null &&
    primaryPremiumPackage !== null &&
    purchasePackageId === primaryPremiumPackage.packageIdentifier;

  return (
    <>
      <Stack.Screen options={{ title: "Premium", presentation: "formSheet" }} />
      <ScrollView
        style={ui.screen}
        contentContainerStyle={[
          ui.contentContainer,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + spacing.xxxl,
          },
        ]}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close paywall"
            style={styles.closeButton}
            onPress={() => {
              router.back();
            }}
          >
            <Text style={styles.closeButtonText}>✕</Text>
          </Pressable>
        </View>

        <View style={ui.heroCard}>
          <Text style={ui.heroTitle}>🎙 ParseCast Premium</Text>
          {premiumTierSummary.map((tier, index) => (
            <View key={tier.key} style={styles.priceRow}>
              {index === 0 ? <Text style={styles.activePrice}>{tier.text}</Text> : <Text style={styles.secondaryPrice}>{tier.text}</Text>}
            </View>
          ))}
          <Text style={ui.bodyText}>✅ Podcast mode (two-voice)</Text>
          <Text style={ui.bodyText}>✅ Ad-free listening</Text>
          <Text style={ui.bodyText}>✅ Download episodes</Text>
          <Text style={ui.bodyText}>✅ Early access to new features</Text>
        </View>

        <View style={ui.card}>
          {loading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={palette.accent} />
              <Text style={styles.loadingText}>Loading purchase options…</Text>
            </View>
          ) : null}

          {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

          <Pressable
            accessibilityRole="button"
            style={[
              ui.primaryButton,
              styles.primaryCta,
              !primaryPremiumPackage || purchasePackageId !== null || restoringPurchases ? styles.disabledCta : null,
            ]}
            disabled={!primaryPremiumPackage || purchasePackageId !== null || restoringPurchases}
            onPress={() => {
              void handlePurchase(primaryPremiumPackage);
            }}
          >
            {isPurchasingPremium ? (
              <ActivityIndicator size="small" color="#000000" />
            ) : (
              <Text style={ui.primaryButtonText}>{premiumCtaLabel}</Text>
            )}
          </Pressable>

          <Text style={styles.creditSectionLabel}>Or buy a credit pack:</Text>
          <View style={styles.creditRow}>
            <Pressable
              style={[ui.secondaryButton, styles.creditButton, !credits5Package || purchasePackageId !== null ? styles.disabledCta : null]}
              disabled={!credits5Package || purchasePackageId !== null || restoringPurchases}
              onPress={() => {
                void handlePurchase(credits5Package);
              }}
            >
              <Text style={ui.secondaryButtonText}>
                {credits5Package ? `5 episodes — ${credits5Package.localizedPrice}` : "5-pack unavailable"}
              </Text>
            </Pressable>
            <Pressable
              style={[ui.secondaryButton, styles.creditButton, !credits10Package || purchasePackageId !== null ? styles.disabledCta : null]}
              disabled={!credits10Package || purchasePackageId !== null || restoringPurchases}
              onPress={() => {
                void handlePurchase(credits10Package);
              }}
            >
              <Text style={ui.secondaryButtonText}>
                {credits10Package ? `10 episodes — ${credits10Package.localizedPrice}` : "10-pack unavailable"}
              </Text>
            </Pressable>
          </View>
          {additionalCreditPackages.map((pkg) => (
            <Pressable
              key={pkg.packageIdentifier}
              style={[ui.secondaryButton, styles.extraCreditButton, purchasePackageId !== null ? styles.disabledCta : null]}
              disabled={purchasePackageId !== null || restoringPurchases}
              onPress={() => {
                void handlePurchase(pkg);
              }}
            >
              <Text style={ui.secondaryButtonText}>
                {pkg.packageIdentifier} — {pkg.localizedPrice}
              </Text>
            </Pressable>
          ))}

          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              disabled={restoringPurchases || purchasePackageId !== null}
              onPress={() => {
                void handleRestore();
              }}
            >
              <Text style={styles.footerLink}>{restoringPurchases ? "Restoring…" : "Restore Purchases"}</Text>
            </Pressable>
            <Text style={styles.footerSeparator}>·</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                router.push(TERMS_ROUTE);
              }}
            >
              <Text style={styles.footerLink}>Terms</Text>
            </Pressable>
            <Text style={styles.footerSeparator}>·</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                router.push(PRIVACY_ROUTE);
              }}
            >
              <Text style={styles.footerLink}>Privacy</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    headerRow: {
      alignItems: "flex-end",
      marginBottom: spacing.xs,
    },
    closeButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      height: 32,
      justifyContent: "center",
      width: 32,
    },
    closeButtonText: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
      lineHeight: 16,
    },
    priceRow: {
      alignItems: "center",
      columnGap: spacing.sm,
      flexDirection: "row",
      marginBottom: spacing.xs,
      marginTop: spacing.sm,
    },
    activePrice: {
      color: palette.accent,
      fontSize: 22,
      fontWeight: "800",
    },
    secondaryPrice: {
      color: palette.textSecondary,
      fontSize: 16,
      fontWeight: "600",
    },
    loadingRow: {
      alignItems: "center",
      columnGap: spacing.sm,
      flexDirection: "row",
      marginBottom: spacing.sm,
    },
    loadingText: {
      color: palette.textSecondary,
      fontSize: 14,
    },
    errorText: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: spacing.sm,
    },
    primaryCta: {
      marginTop: spacing.xs,
    },
    disabledCta: {
      opacity: 0.65,
    },
    creditSectionLabel: {
      color: palette.textSecondary,
      fontSize: 14,
      marginTop: spacing.md,
    },
    creditRow: {
      columnGap: spacing.sm,
      flexDirection: "row",
      marginTop: spacing.xs,
    },
    creditButton: {
      flex: 1,
      marginTop: 0,
      minHeight: 44,
      paddingHorizontal: spacing.xs,
    },
    extraCreditButton: {
      marginTop: spacing.xs,
      minHeight: 42,
    },
    footerRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "center",
      marginTop: spacing.md,
    },
    footerLink: {
      color: palette.textSecondary,
      fontSize: 13,
      fontWeight: "600",
    },
    footerSeparator: {
      color: palette.textMuted,
      fontSize: 13,
      marginHorizontal: spacing.xs,
    },
  });
