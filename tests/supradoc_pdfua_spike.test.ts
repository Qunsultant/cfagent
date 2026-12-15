/**
 * SupraDoc PDF/UA + PDF/A spike (#7152, DOCS+UX+PDFUA slice).
 *
 * EVIDENCE, NOT A CONFORMANCE CLAIM. This file proves in code what
 * pdf-lib 1.17.1 (the repo's installed version, package.json) can and
 * cannot do, against the installed package — not against documentation:
 *
 * Attainable (asserted on saved bytes):
 * - document metadata (title, author, dates) via the public API;
 * - /Lang via public `setLanguage`;
 * - DisplayDocTitle via public `catalog.getOrCreateViewerPreferences()`;
 * - a minimal XMP metadata stream via low-level `context.flateStream`.
 *
 * Not attainable (asserted as absence, two independent checks each):
 * - no tagged-PDF / structure-tree authoring API: no StructTreeRoot /
 *   StructElem surface in the exports, on PDFDocument.prototype, or in
 *   the installed es/ + cjs/ sources (grep-verified while writing this
 *   test), and no /StructTreeRoot or /MarkInfo in a saved document;
 * - no embedded fonts with the installed subset: standard 14 fonts
 *   produce no /FontFile in the saved bytes, and fontkit (required for
 *   custom embedding) is not installed.
 *
 * The conformance record therefore stays "not-conformant" for PDF/UA
 * (ISO 14289) and PDF/A (ISO 19005) — see src/supra/supradoc/
 * pdfConformance.ts and the options memo in docs/supra/supradoc.md §6.
 * No second PDF engine is added here; no structure tree is hand-rolled.
 */
import { describe, expect, it } from "vitest";
import {
  decodePDFRawStream,
  PDFDocument,
  PDFName,
  PDFStream,
  StandardFonts,
  beginMarkedContent,
  endMarkedContent,
} from "pdf-lib";
import * as pdfLib from "pdf-lib";
import {
  applyPdfConformanceMetadata,
  attachXmpMetadata,
  buildMinimalXmp,
  createPdfConformanceRecord,
  readPdfConformance,
} from "../src/supra/supradoc/core/pdfConformance";

const FIXED_DATE = new Date("2026-12-03T12:00:00.000Z");

async function buildSpikeDoc() {
  const doc = await PDFDocument.create();
  applyPdfConformanceMetadata(doc, {
    title: "Spike Report",
    author: "SupraDoc spike",
    language: "en-US",
    creationDate: FIXED_DATE,
    modificationDate: FIXED_DATE,
  });
  attachXmpMetadata(
    doc,
    buildMinimalXmp({ title: "Spike Report", author: "SupraDoc spike" }),
  );
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("Spike body", { x: 48, y: 752, size: 12, font });
  return doc;
}

function asLatin1(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("latin1");
}

describe("supradoc PDF/UA + PDF/A spike (pdf-lib 1.17.1)", () => {
  it("attainable: metadata + /Lang + DisplayDocTitle + XMP stream are carried in the saved bytes", async () => {
    const doc = await buildSpikeDoc();
    const bytes = await doc.save({ useObjectStreams: false });
    const text = asLatin1(bytes);

    // Metadata entries (title/author are stored hex-encoded, so match the keys).
    expect(text).toContain("/Title");
    expect(text).toContain("/Author");
    // /Lang via the public setLanguage API.
    expect(text).toContain("/Lang (en-US)");
    // DisplayDocTitle via the public ViewerPreferences API.
    expect(text).toContain("/DisplayDocTitle true");
    // XMP metadata stream attached to the catalog (flate-compressed, so
    // the packet itself is asserted after a reload below, not here).
    expect(text).toContain("/Metadata");
    expect(text).toContain("/Subtype /XML");

    // Round-trip: the reloaded document reports the same metadata.
    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getTitle()).toBe("Spike Report");
    expect(loaded.getAuthor()).toBe("SupraDoc spike");
    const inspection = readPdfConformance(loaded);
    expect(inspection.language).toBe("en-US");
    expect(inspection.displayDocTitle).toBe(true);
    expect(inspection.xmpAttached).toBe(true);
    expect(inspection.title).toBe("Spike Report");
  });

  it("attainable: the attached XMP stream decodes to the packet we built", async () => {
    const doc = await buildSpikeDoc();
    const bytes = await doc.save();
    const loaded = await PDFDocument.load(bytes);
    const metadata = loaded.catalog.lookup(PDFName.of("Metadata"));
    expect(metadata).toBeInstanceOf(PDFStream);
    const decoded = decodePDFRawStream(metadata as PDFStream);
    const xml = Buffer.from(decoded.getBytes()).toString("utf8");
    expect(xml).toContain("x:xmpmeta");
    expect(xml).toContain("Spike Report");
    expect(xml).not.toContain("pdfaid");
  });

  it("not attainable: no tagged-PDF / structure-tree authoring API exists on installed pdf-lib", async () => {
    // Check 1 — the export surface: no StructTree / StructElem symbol.
    const exportNames = Object.keys(pdfLib);
    expect(exportNames.filter((name) => /StructTree|StructElem/i.test(name))).toEqual([]);
    expect(
      (pdfLib as Record<string, unknown>).PDFStructTreeRoot,
    ).toBeUndefined();
    expect(
      (pdfLib as Record<string, unknown>).PDFStructElem,
    ).toBeUndefined();

    // Check 2 — the PDFDocument prototype: no structure/tagged authoring method.
    const protoNames = Object.getOwnPropertyNames(PDFDocument.prototype);
    expect(
      protoNames.filter((name) => /structtree|structelem|tagged|markcontent/i.test(name)),
    ).toEqual([]);
    const proto = PDFDocument.prototype as unknown as Record<string, unknown>;
    expect(proto.setStructTreeRoot).toBeUndefined();
    expect(proto.markContent).toBeUndefined();
    expect(proto.addStructElement).toBeUndefined();

    // beginMarkedContent / endMarkedContent exist, but they are raw
    // content-stream operators (BMC/EMC), not structure authoring: they
    // build no StructTreeRoot, and a document using only them carries none.
    expect(typeof beginMarkedContent).toBe("function");
    expect(typeof endMarkedContent).toBe("function");
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    page.pushOperators(beginMarkedContent("Span"), endMarkedContent());
    const bytes = await doc.save({ useObjectStreams: false });
    expect(asLatin1(bytes)).not.toContain("/StructTreeRoot");
    expect(asLatin1(bytes)).not.toContain("/MarkInfo");
  });

  it("not attainable: standard fonts are not embedded, and no custom embedding path is installed", async () => {
    const doc = await buildSpikeDoc();
    const bytes = await doc.save({ useObjectStreams: false });
    // Check 1 — saved bytes carry no embedded font program.
    expect(asLatin1(bytes)).not.toContain("/FontFile");
    // Check 2 — the conformance record says so with the reason named:
    // custom embedding needs fontkit, which is not installed.
    const record = createPdfConformanceRecord(doc, {
      title: "Spike Report",
      author: "SupraDoc spike",
    });
    expect(record.embeddedFonts).toBe(false);
    expect(record.reasons.join(" ")).toContain("fontkit");
  });

  it("honest record: PDF/UA and PDF/A stay not-conformant with the reasons attached", async () => {
    const doc = await buildSpikeDoc();
    const record = createPdfConformanceRecord(doc, {
      title: "Spike Report",
      author: "SupraDoc spike",
    });
    expect(record.pdfUa).toBe("not-conformant");
    expect(record.pdfA).toBe("not-conformant");
    expect(record.reasons).toHaveLength(3);
    expect(record.reasons.join(" ")).toContain("structure-tree");
    expect(record.reasons.join(" ")).toContain("ISO 14289");
    expect(record.reasons.join(" ")).toContain("ISO 19005");
    expect(record.displayDocTitle).toBe(true);
    expect(record.xmpAttached).toBe(true);
    expect(record.language).toBe("en-US");
  });

  it("determinism: identical inputs produce identical bytes", async () => {
    const first = await (await buildSpikeDoc()).save();
    const second = await (await buildSpikeDoc()).save();
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
  });
});
