const STORAGE_KEY = "parsecast.pending-email-verification";

interface PendingVerificationRecord {
  email: string;
}

function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export async function loadPendingEmailVerification(): Promise<PendingVerificationRecord | null> {
  const storage = getStorage();
  if (!storage) {
    return null;
  }

  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) {
    return null;
  }

  const parsed = JSON.parse(raw) as Partial<PendingVerificationRecord>;
  if (typeof parsed.email !== "string") {
    return null;
  }

  const email = parsed.email.trim().toLowerCase();
  return email.length > 0 ? { email } : null;
}

export function savePendingEmailVerification(value: PendingVerificationRecord | null): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }

  if (!value) {
    storage.removeItem(STORAGE_KEY);
    return;
  }

  storage.setItem(STORAGE_KEY, JSON.stringify({ email: value.email.trim().toLowerCase() }));
}
