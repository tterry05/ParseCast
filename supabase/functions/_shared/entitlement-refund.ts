import type { AuthContext } from "./auth.ts";
import type { RequestLogger } from "./log.ts";

export type EntitlementSource = "subscription_credit" | "trial" | "credit" | "rewarded_ad";
export type EntitlementRefundReason = "refunded" | "already_refunded" | "missing_ledger";

export interface EntitlementRefundResult {
  refunded: boolean;
  reason: EntitlementRefundReason;
}

export function describeEntitlementRefundResult(result: EntitlementRefundResult): string {
  if (result.refunded) {
    return "Credit refunded.";
  }

  if (result.reason === "already_refunded") {
    return "Credit was already refunded.";
  }

  return "No additional credit was consumed.";
}

interface UsageLedgerStateRow {
  counted_as_usage: boolean;
}

interface UsageLedgerTouchRow {
  request_id: string;
}

interface UserQuotaCounterRow {
  user_id: string;
  subscription_credits: number;
  trial_generations_remaining: number;
  credit_balance: number;
  pro_generations_used: number;
}

interface RewardedGrantRow {
  id: string;
}

type UsageLedgerState = "marked" | "already_refunded" | "missing_ledger";

const MAX_QUOTA_REFUND_RETRIES = 5;
const PRO_GENERATIONS_CAP = 75;
const USER_ENTITLEMENT_LEDGER_TABLE = "generation_character_usage_ledger";
const ANONYMOUS_ENTITLEMENT_LEDGER_TABLE = "anonymous_character_usage_ledger";

function assertAnonymousDeviceId(authContext: AuthContext): string {
  if (authContext.anonymousDeviceId && authContext.anonymousDeviceId.trim().length > 0) {
    return authContext.anonymousDeviceId.trim().toLowerCase();
  }

  throw new Error("Anonymous refund requires x-parsecast-anonymous-device-id.");
}

async function markUsageLedgerForRefund(
  authContext: AuthContext,
  canonicalRequestId: string
): Promise<UsageLedgerState> {
  if (authContext.isAnonymous) {
    const anonymousDeviceId = assertAnonymousDeviceId(authContext);
    const { data, error } = await authContext.serviceClient
      .from(ANONYMOUS_ENTITLEMENT_LEDGER_TABLE)
      .update({
        counted_as_usage: false,
      })
      .eq("device_id", anonymousDeviceId)
      .eq("request_id", canonicalRequestId)
      .eq("counted_as_usage", true)
      .select("request_id")
      .limit(1)
      .maybeSingle<UsageLedgerTouchRow>();

    if (error) {
      throw new Error(`Unable to mark anonymous entitlement ledger refund: ${error.message}`);
    }

    if (data) {
      return "marked";
    }

    const { data: ledgerRow, error: lookupError } = await authContext.serviceClient
      .from(ANONYMOUS_ENTITLEMENT_LEDGER_TABLE)
      .select("counted_as_usage")
      .eq("device_id", anonymousDeviceId)
      .eq("request_id", canonicalRequestId)
      .limit(1)
      .maybeSingle<UsageLedgerStateRow>();

    if (lookupError) {
      throw new Error(`Unable to read anonymous entitlement ledger: ${lookupError.message}`);
    }

    if (!ledgerRow) {
      return "missing_ledger";
    }

    return ledgerRow.counted_as_usage ? "marked" : "already_refunded";
  }

  const { data, error } = await authContext.serviceClient
    .from(USER_ENTITLEMENT_LEDGER_TABLE)
    .update({
      counted_as_usage: false,
    })
    .eq("user_id", authContext.userId)
    .eq("request_id", canonicalRequestId)
    .eq("counted_as_usage", true)
    .select("request_id")
    .limit(1)
    .maybeSingle<UsageLedgerTouchRow>();

  if (error) {
    throw new Error(`Unable to mark entitlement ledger refund: ${error.message}`);
  }

  if (data) {
    return "marked";
  }

  const { data: ledgerRow, error: lookupError } = await authContext.serviceClient
    .from(USER_ENTITLEMENT_LEDGER_TABLE)
    .select("counted_as_usage")
    .eq("user_id", authContext.userId)
    .eq("request_id", canonicalRequestId)
    .limit(1)
    .maybeSingle<UsageLedgerStateRow>();

  if (lookupError) {
    throw new Error(`Unable to read entitlement ledger: ${lookupError.message}`);
  }

  if (!ledgerRow) {
    return "missing_ledger";
  }

  return ledgerRow.counted_as_usage ? "marked" : "already_refunded";
}

async function restoreUsageLedgerFlag(
  authContext: AuthContext,
  canonicalRequestId: string,
  logger: RequestLogger
): Promise<void> {
  if (authContext.isAnonymous) {
    const anonymousDeviceId = assertAnonymousDeviceId(authContext);
    const { error } = await authContext.serviceClient
      .from(ANONYMOUS_ENTITLEMENT_LEDGER_TABLE)
      .update({
        counted_as_usage: true,
      })
      .eq("device_id", anonymousDeviceId)
      .eq("request_id", canonicalRequestId)
      .eq("counted_as_usage", false);

    if (error) {
      logger.error("entitlement-refund-rollback-failed", {
        isAnonymous: true,
        canonicalRequestId,
        errorMessage: error.message,
      });
    }

    return;
  }

  const { error } = await authContext.serviceClient
    .from(USER_ENTITLEMENT_LEDGER_TABLE)
    .update({
      counted_as_usage: true,
    })
    .eq("user_id", authContext.userId)
    .eq("request_id", canonicalRequestId)
    .eq("counted_as_usage", false);

  if (error) {
    logger.error("entitlement-refund-rollback-failed", {
      isAnonymous: false,
      canonicalRequestId,
      errorMessage: error.message,
    });
  }
}

async function withUserQuotaCounterUpdate(
  authContext: AuthContext,
  updateCounter: (row: UserQuotaCounterRow) => {
    field: "trial_generations_remaining" | "credit_balance";
    from: number;
    to: number;
  }
): Promise<void> {
  for (let attempt = 0; attempt < MAX_QUOTA_REFUND_RETRIES; attempt += 1) {
    const { data: quotaRow, error: quotaError } = await authContext.serviceClient
      .from("user_quotas")
      .select("user_id, subscription_credits, trial_generations_remaining, credit_balance, pro_generations_used")
      .eq("user_id", authContext.userId)
      .limit(1)
      .maybeSingle<UserQuotaCounterRow>();

    if (quotaError) {
      throw new Error(`Could not load user quota for refund: ${quotaError.message}`);
    }

    if (!quotaRow) {
      throw new Error("Could not load user quota for refund: row not found.");
    }

    const update = updateCounter(quotaRow);
    const { data: updatedRow, error: updateError } = await authContext.serviceClient
      .from("user_quotas")
      .update({
        [update.field]: update.to,
      })
      .eq("user_id", authContext.userId)
      .eq(update.field, update.from)
      .select("user_id")
      .limit(1)
      .maybeSingle<{ user_id: string }>();

    if (updateError) {
      throw new Error(`Could not update user quota refund: ${updateError.message}`);
    }

    if (updatedRow) {
      return;
    }
  }

  throw new Error("Could not apply entitlement refund due to concurrent quota updates.");
}

async function refundSubscriptionCredits(
  authContext: AuthContext,
  requiredCredits: number
): Promise<void> {
  const creditIncrement = Math.max(1, Math.floor(requiredCredits));

  for (let attempt = 0; attempt < MAX_QUOTA_REFUND_RETRIES; attempt += 1) {
    const { data: quotaRow, error: quotaError } = await authContext.serviceClient
      .from("user_quotas")
      .select("user_id, subscription_credits, pro_generations_used")
      .eq("user_id", authContext.userId)
      .limit(1)
      .maybeSingle<Pick<UserQuotaCounterRow, "user_id" | "subscription_credits" | "pro_generations_used">>();

    if (quotaError) {
      throw new Error(`Could not load user quota for refund: ${quotaError.message}`);
    }

    if (!quotaRow) {
      throw new Error("Could not load user quota for refund: row not found.");
    }

    const refundableCredits = Math.min(
      creditIncrement,
      Math.max(PRO_GENERATIONS_CAP - quotaRow.subscription_credits, 0)
    );

    if (refundableCredits === 0) {
      return;
    }

    const nextSubscriptionCredits = quotaRow.subscription_credits + refundableCredits;
    const nextProGenerationsUsed = Math.max(quotaRow.pro_generations_used - refundableCredits, 0);
    const { data: updatedRow, error: updateError } = await authContext.serviceClient
      .from("user_quotas")
      .update({
        subscription_credits: nextSubscriptionCredits,
        pro_generations_used: nextProGenerationsUsed,
      })
      .eq("user_id", authContext.userId)
      .eq("subscription_credits", quotaRow.subscription_credits)
      .eq("pro_generations_used", quotaRow.pro_generations_used)
      .select("user_id")
      .limit(1)
      .maybeSingle<{ user_id: string }>();

    if (updateError) {
      throw new Error(`Could not update user quota refund: ${updateError.message}`);
    }

    if (updatedRow) {
      return;
    }
  }

  throw new Error("Could not apply entitlement refund due to concurrent quota updates.");
}

async function refundTrialGeneration(authContext: AuthContext): Promise<void> {
  await withUserQuotaCounterUpdate(authContext, (row) => ({
    field: "trial_generations_remaining",
    from: row.trial_generations_remaining,
    to: row.trial_generations_remaining + 1,
  }));
}

async function refundCredits(
  authContext: AuthContext,
  requiredCredits: number
): Promise<void> {
  await withUserQuotaCounterUpdate(authContext, (row) => ({
    field: "credit_balance",
    from: row.credit_balance,
    to: row.credit_balance + Math.max(1, Math.floor(requiredCredits)),
  }));
}

async function refundRewardedGrant(authContext: AuthContext): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_QUOTA_REFUND_RETRIES; attempt += 1) {
    const { data: grant, error: grantError } = await authContext.serviceClient
      .from("rewarded_ad_grants")
      .select("id")
      .eq("user_id", authContext.userId)
      .eq("consumed", true)
      .order("granted_at", { ascending: false })
      .limit(1)
      .maybeSingle<RewardedGrantRow>();

    if (grantError) {
      throw new Error(`Could not load rewarded grant for refund: ${grantError.message}`);
    }

    if (!grant) {
      return false;
    }

    const { data: restoredGrant, error: restoreError } = await authContext.serviceClient
      .from("rewarded_ad_grants")
      .update({
        consumed: false,
      })
      .eq("id", grant.id)
      .eq("consumed", true)
      .select("id")
      .limit(1)
      .maybeSingle<RewardedGrantRow>();

    if (restoreError) {
      throw new Error(`Could not restore rewarded grant for refund: ${restoreError.message}`);
    }

    if (restoredGrant) {
      return true;
    }
  }

  throw new Error("Could not restore rewarded grant refund due to concurrent updates.");
}

async function applyEntitlementRefund(params: {
  authContext: AuthContext;
  source: EntitlementSource;
  requiredCredits: number;
}): Promise<void> {
  switch (params.source) {
    case "subscription_credit":
      await refundSubscriptionCredits(params.authContext, params.requiredCredits);
      return;
    case "trial":
      await refundTrialGeneration(params.authContext);
      return;
    case "credit":
      await refundCredits(params.authContext, params.requiredCredits);
      return;
    case "rewarded_ad": {
      const restored = await refundRewardedGrant(params.authContext);
      if (!restored) {
        throw new Error("No consumed rewarded ad grant was available to refund.");
      }
      return;
    }
    default:
      return;
  }
}

export async function refundConsumedEntitlement(params: {
  authContext: AuthContext;
  canonicalRequestId: string;
  source: EntitlementSource;
  requiredCredits: number;
  logger: RequestLogger;
}): Promise<EntitlementRefundResult> {
  const ledgerState = await markUsageLedgerForRefund(params.authContext, params.canonicalRequestId);
  if (ledgerState === "already_refunded") {
    params.logger.info("entitlement-refund-skipped", {
      canonicalRequestId: params.canonicalRequestId,
      source: params.source,
      reason: "already_refunded",
    });
    return {
      refunded: false,
      reason: "already_refunded",
    };
  }

  if (ledgerState === "missing_ledger") {
    params.logger.warn("entitlement-refund-skipped", {
      canonicalRequestId: params.canonicalRequestId,
      source: params.source,
      reason: "missing_ledger",
    });
    return {
      refunded: false,
      reason: "missing_ledger",
    };
  }

  try {
    await applyEntitlementRefund({
      authContext: params.authContext,
      source: params.source,
      requiredCredits: params.requiredCredits,
    });

    params.logger.info("entitlement-refund-applied", {
      canonicalRequestId: params.canonicalRequestId,
      source: params.source,
      requiredCredits: params.requiredCredits,
    });
    return {
      refunded: true,
      reason: "refunded",
    };
  } catch (error) {
    await restoreUsageLedgerFlag(params.authContext, params.canonicalRequestId, params.logger);
    throw error;
  }
}
