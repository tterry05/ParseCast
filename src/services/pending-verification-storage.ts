import { Directory, File, Paths } from "expo-file-system";

const PENDING_EMAIL_VERIFICATION_FILE = "pending-email-verification.json";
const PENDING_VERIFICATION_DIRECTORY = "parsecast";

interface PendingVerificationRecord {
  email: string;
}

const verificationDirectory = new Directory(Paths.document, PENDING_VERIFICATION_DIRECTORY);
const verificationFile = new File(verificationDirectory, PENDING_EMAIL_VERIFICATION_FILE);

function ensureDirectory(): void {
  if (!verificationDirectory.exists) {
    verificationDirectory.create({
      intermediates: true,
      idempotent: true,
    });
  }
}

export async function loadPendingEmailVerification(): Promise<PendingVerificationRecord | null> {
  if (!verificationFile.exists) {
    return null;
  }

  const text = await verificationFile.text();
  if (!text) {
    return null;
  }

  const parsed = JSON.parse(text) as Partial<PendingVerificationRecord>;
  if (typeof parsed.email !== "string") {
    return null;
  }

  const email = parsed.email.trim().toLowerCase();
  return email.length > 0 ? { email } : null;
}

export function savePendingEmailVerification(value: PendingVerificationRecord | null): void {
  ensureDirectory();

  if (!value) {
    if (verificationFile.exists) {
      verificationFile.delete();
    }
    return;
  }

  verificationFile.create({
    intermediates: true,
    overwrite: true,
  });
  verificationFile.write(JSON.stringify(value));
}
