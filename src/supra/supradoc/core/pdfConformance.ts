/**
 * SupraDoc PDF conformance — the attainable subset on pdf-lib 1.17.1 (#7152).
 *
 * Honest status (spike-proven in tests/supradoc_pdfua_spike.test.ts, do not
 * over-claim): pdf-lib 1.17.1 has NO tagged-PDF / structure-tree authoring
 * API — there is no StructTreeRoot/StructElem surface anywhere in the
 * installed package, and `beginMarkedContent`/`endMarkedContent` are raw
 * content-stream operators, not structure authoring. Building a structure
 * tree through low-level dictionary calls would be hand-rolling a format
 * engine, which the owner ruled out. So every record this module produces
 * says `pdfUa: "not-conformant"` and `pdfA: "not-conformant"` until a
 * tagged-PDF path exists (options memo: supradoc.md §6 — Typst WASM /
 * pdfkit / defer; owner decision pending, no second PDF engine in this PR).
 *
 * What IS attainable and what this module does:
 * - document metadata: title, author, /Lang (public `setTitle` /
 *   `setAuthor` / `setLanguage`), DisplayDocTitle (public
 *   `catalog.getOrCreateViewerPreferences().setDisplayDocTitle(true)`),
 *   creation/modification dates passed in by the caller (never a
 *   wall-clock read here — determinism rule, §3.2);
 * - a minimal XMP metadata stream attached to the catalog via the
 *   low-level `context.flateStream` API (no structure tree involved).
 *   The packet carries title/creator only — it is NOT a PDF/A
 *   identification schema (no pdfaid:part/conformance), so it does not
 *   make anything PDF/A.
 * - embedded fonts: NOT attainable with the installed subset. Standard
 *   14 fonts are not embedded (spike: no /FontFile in the saved bytes)
 *   and custom embedding needs fontkit, which is not installed. This
 *   module never embeds a font, so the record always says
 *   `embeddedFonts: false` with the reason.
 *
 * Zero DO dependency: pure pdf-lib calls, no I/O, no agent, no store.
 * Deterministic: identical inputs ⇒ identical bytes (fixed dates in,
 * no clock reads, no randomness).
 */
import {
  PDFDocument,
  PDFName,
  PDFStream,
  PDFString,
} from "pdf-lib";

export type PdfConformanceStatus = "conformant" | "not-conformant";

export interface PdfConformanceMetadataInput {
  /** Report title — becomes the document /Title and the XMP dc:title. */
  title: string;
  /** Report author, when known. */
  author?: string;
  /** BCP 47 language tag for the document /Lang entry. Default "en-US". */
  language?: string;
  /** Run-owned timestamps (determinism: passed in, never read here). */
  creationDate?: Date;
  modificationDate?: Date;
}

export interface PdfConformanceInspection {
  title: string | undefined;
  author: string | undefined;
  language: string | undefined;
  displayDocTitle: boolean;
  xmpAttached: boolean;
  hasStructTreeRoot: boolean;
  hasMarkedContent: boolean;
}

/**
 * Per-artifact conformance record. The engine carries this on the
 * artifact outcome; serve/fetch surfaces may read it, but it is a
 * statement of what was (not) built — never a conformance claim.
 */
export interface PdfConformanceRecord {
  title: string;
  author: string | undefined;
  language: string;
  displayDocTitle: boolean;
  xmpAttached: boolean;
  embeddedFonts: false;
  pdfUa: PdfConformanceStatus;
  pdfA: PdfConformanceStatus;
  /** Why the statuses are what they are — never empty when not-conformant. */
  reasons: string[];
}

export const PDF_UA_NOT_CONFORMANT_REASON =
  "No tagged PDF: pdf-lib 1.17.1 has no structure-tree authoring API " +
  "(/StructTreeRoot absent), so PDF/UA (ISO 14289) is not attainable " +
  "without a tagged-PDF path (see supradoc.md §6 options memo).";

export const PDF_A_NOT_CONFORMANT_REASON =
  "No PDF/A archival form (ISO 19005): PDF/A requires a tagged PDF plus " +
  "embedded fonts plus a PDF/A XMP identification schema; none of the " +
  "three is attainable on pdf-lib 1.17.1 as installed.";

export const FONTS_NOT_EMBEDDED_REASON =
  "No embedded fonts: the standard 14 fonts are not embedded, and custom " +
  "font embedding needs fontkit, which is not installed.";

/** Apply the attainable metadata subset to a fresh or existing document. */
export function applyPdfConformanceMetadata(
  doc: PDFDocument,
  input: PdfConformanceMetadataInput,
): void {
  doc.setTitle(input.title);
  if (input.author !== undefined) doc.setAuthor(input.author);
  doc.setLanguage(input.language ?? "en-US");
  if (input.creationDate !== undefined) {
    doc.setCreationDate(input.creationDate);
  }
  if (input.modificationDate !== undefined) {
    doc.setModificationDate(input.modificationDate);
  }
  // Public pdf-lib API (ViewerPreferences.setDisplayDocTitle).
  doc.catalog.getOrCreateViewerPreferences().setDisplayDocTitle(true);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Minimal XMP packet: title + creator only. Deliberately NOT a PDF/A
 * identification packet — no pdfaid:part/conformance claims.
 */
export function buildMinimalXmp(input: PdfConformanceMetadataInput): string {
  const title = escapeXml(input.title);
  const creator = input.author !== undefined ? escapeXml(input.author) : "";
  return (
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n' +
    '<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="SupraDoc">\n' +
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n' +
    '  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">\n' +
    `   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title}</rdf:li></rdf:Alt></dc:title>\n` +
    (creator
      ? `   <dc:creator><rdf:Seq><rdf:li>${creator}</rdf:li></rdf:Seq></dc:creator>\n`
      : "") +
    "  </rdf:Description>\n" +
    " </rdf:RDF>\n" +
    "</x:xmpmeta>\n" +
    '<?xpacket end="w"?>'
  );
}

/**
 * Attach an XMP metadata stream to the catalog via pdf-lib's low-level
 * `context.flateStream` API. Returns true when the stream was attached.
 * This is dictionary/stream plumbing, not a structure tree.
 */
export function attachXmpMetadata(doc: PDFDocument, xmpXml: string): boolean {
  const stream = doc.context.flateStream(new TextEncoder().encode(xmpXml), {
    Type: PDFName.of("Metadata"),
    Subtype: PDFName.of("XML"),
  });
  const streamRef = doc.context.register(stream);
  doc.catalog.set(PDFName.of("Metadata"), streamRef);
  return true;
}

/** Read back what the document actually carries (inspection, not trust). */
export function readPdfConformance(doc: PDFDocument): PdfConformanceInspection {
  const lang = doc.catalog.lookup(PDFName.of("Lang"));
  const metadata = doc.catalog.lookup(PDFName.of("Metadata"));
  const structTreeRoot = doc.catalog.lookup(PDFName.of("StructTreeRoot"));
  const markInfo = doc.catalog.lookup(PDFName.of("MarkInfo"));
  return {
    title: doc.getTitle() || undefined,
    author: doc.getAuthor() || undefined,
    language: lang instanceof PDFString ? lang.asString() : undefined,
    displayDocTitle:
      doc.catalog.getViewerPreferences()?.getDisplayDocTitle() ?? false,
    xmpAttached: metadata instanceof PDFStream,
    hasStructTreeRoot: structTreeRoot !== undefined,
    hasMarkedContent: markInfo !== undefined,
  };
}

/**
 * Build the per-artifact conformance record for a document. The statuses
 * are honest by construction: until a tagged-PDF path exists, PDF/UA and
 * PDF/A are "not-conformant" with the reasons attached.
 */
export function createPdfConformanceRecord(
  doc: PDFDocument,
  input: PdfConformanceMetadataInput,
): PdfConformanceRecord {
  const inspection = readPdfConformance(doc);
  const language = inspection.language ?? input.language ?? "en-US";
  const reasons: string[] = [
    PDF_UA_NOT_CONFORMANT_REASON,
    PDF_A_NOT_CONFORMANT_REASON,
    FONTS_NOT_EMBEDDED_REASON,
  ];
  return {
    title: inspection.title ?? input.title,
    author: inspection.author ?? input.author,
    language,
    displayDocTitle: inspection.displayDocTitle,
    xmpAttached: inspection.xmpAttached,
    embeddedFonts: false,
    pdfUa: "not-conformant",
    pdfA: "not-conformant",
    reasons,
  };
}

/** Type guard for the one thing this module must never claim. */
export function isPdfUaConformant(record: PdfConformanceRecord): boolean {
  return record.pdfUa === "conformant";
}
