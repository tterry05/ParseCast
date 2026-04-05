import {
  getLegalDocument,
  getLegalDocumentMarkdown,
  type LegalDocumentSlug,
} from "../../src/lib/legal-content";

export function LegalDocumentPage({ slug }: Readonly<{ slug: LegalDocumentSlug }>) {
  const document = getLegalDocument(slug);
  const markdown = getLegalDocumentMarkdown(slug);

  return (
    <>
      <h1 className="title">{document.title}</h1>
      <p className="subtitle">{document.description}</p>
      <section className="markdownCard" aria-label={document.title}>
        <pre className="markdownText">{markdown}</pre>
      </section>
    </>
  );
}
