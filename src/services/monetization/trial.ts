export const INSTALL_BONUS_GENERATIONS = 1;
export const SIGNUP_BONUS_GENERATIONS = 2;
export const PRO_TRIAL_DAYS = 3;
export const PRO_TRIAL_GENERATION_CAP = 50;
export const PRO_GENERATIONS_CAP = 75;

const MS_PER_DAY = 86_400_000;

export interface TrialWindow {
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  daysRemaining: number;
  generationCap: number;
}

export function resolveTrialWindow(params: {
  isPremium: boolean;
  trialGenerationsRemaining: number;
  premiumExpiresAt: string | null;
}): TrialWindow {
  const trialRemaining =
    typeof params.trialGenerationsRemaining === "number" && Number.isFinite(params.trialGenerationsRemaining)
      ? Math.max(Math.floor(params.trialGenerationsRemaining), 0)
      : 0;

  if (!params.isPremium || trialRemaining <= 0 || !params.premiumExpiresAt) {
    return {
      isActive: false,
      startsAt: null,
      endsAt: null,
      daysRemaining: 0,
      generationCap: 0,
    };
  }

  const endsAtMs = Date.parse(params.premiumExpiresAt);
  if (!Number.isFinite(endsAtMs)) {
    return {
      isActive: false,
      startsAt: null,
      endsAt: null,
      daysRemaining: 0,
      generationCap: 0,
    };
  }

  const isActive = endsAtMs > Date.now();
  if (!isActive) {
    return {
      isActive: false,
      startsAt: null,
      endsAt: null,
      daysRemaining: 0,
      generationCap: 0,
    };
  }

  const startsAtMs = endsAtMs - PRO_TRIAL_DAYS * MS_PER_DAY;
  const daysRemaining = Math.max(Math.ceil((endsAtMs - Date.now()) / MS_PER_DAY), 0);

  return {
    isActive,
    startsAt: new Date(startsAtMs).toISOString(),
    endsAt: params.premiumExpiresAt,
    daysRemaining,
    generationCap: PRO_TRIAL_GENERATION_CAP,
  };
}
