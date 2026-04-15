// Small date formatting utilities used by account UI and tests
export const PREMIUM_EXPIRY_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

export function formatPremiumExpiryDate(value: string | Date | number): string {
  const parsed = typeof value === 'string' ? new Date(value) : new Date(value as any);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString(undefined, PREMIUM_EXPIRY_DATE_FORMAT);
}
