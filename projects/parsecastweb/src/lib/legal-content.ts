import { readFileSync } from "node:fs";
import path from "node:path";

export type LegalDocumentSlug = "privacy" | "terms";

interface LegalDocumentConfig {
  readonly slug: LegalDocumentSlug;
  readonly title: string;
  readonly description: string;
  readonly route: string;
  readonly markdownFile: string;
}

const LEGAL_DOCUMENTS: Record<LegalDocumentSlug, LegalDocumentConfig> = {
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    description: "How ParseCast collects, uses, and protects user information.",
    route: "/privacy",
    markdownFile: "privacy-policy.md",
  },
  terms: {
    slug: "terms",
    title: "Terms & Conditions",
    description: "Service terms governing usage, subscriptions, and acceptable use.",
    route: "/terms",
    markdownFile: "terms-and-conditions.md",
  },
};

const legalDocsDirectory = path.resolve(process.cwd(), "..", "..", "docs", "legal");

export function getLegalDocument(slug: LegalDocumentSlug): LegalDocumentConfig {
  return LEGAL_DOCUMENTS[slug];
}

export function getLegalLinks(): ReadonlyArray<Pick<LegalDocumentConfig, "slug" | "title" | "route">> {
  return Object.values(LEGAL_DOCUMENTS).map(({ slug, title, route }) => ({
    slug,
    title,
    route,
  }));
}

export function getLegalDocumentMarkdown(slug: LegalDocumentSlug): string {
  const document = getLegalDocument(slug);
  const filePath = path.join(legalDocsDirectory, document.markdownFile);

  return readFileSync(filePath, "utf8").trim();
}
