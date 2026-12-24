import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// #7800 singularity: SupraDoc is the ONLY document-generation AND
// report-storage/index/config home. No pdf-lib/@e965/xlsx import, no
// old parallel generation module, and no report storage/index/config
// implementation outside src/supra/supradoc. Every moved path is
// archived path-mirrored with a successor marker; outside consumers
// reach storage only through @supra/doc/storage (or @supra/doc/client
// for the client-safe vocabulary).
// pin-source: MOVED table below is the migration record; archive and
// successor existence are derived from disk, counts are not pinned.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const RENDERERS = [
  "discoveryReportCsv",
  "discoveryReportPdf",
  "discoveryReportXlsx",
  "opportunityHuntReportPdf",
  "optionsReportPdf",
  "optionsReportXlsx",
  "pdfDrawing",
  "pdfText",
  "researchReportCsv",
  "researchReportPdf",
  "researchReportXlsx",
  "screenerReportCsv",
  "screenerReportPdf",
  "screenerReportTemplate",
  "screenerReportXlsx",
  "strategyReport",
] as const;

// old live path -> successor inside the SupraDoc home. The archive
// path is derived: archive/<old dir>/<basename>.deprecated.ts.
const MOVED: ReadonlyArray<readonly [string, string]> = [
  ...RENDERERS.map(
    (n) =>
      [
        `src/trading/${n}.ts`,
        `src/supra/supradoc/core/renderers/${n}.ts`,
      ] as const,
  ),
  ["src/services/unifiedReportPipeline.ts", "src/supra/supradoc/core/reportPipeline.ts"],
  ["src/services/stockReportArtifacts.ts", "src/supra/supradoc/core/stockArtifacts.ts"],
  ["src/services/generateJobs.ts", "src/supra/supradoc/core/generateJobs.ts"],
  ["src/services/goalScreenReports.ts", "src/supra/supradoc/core/renderers/goalScreenReports.ts"],
  ["src/client/researchReports.ts", "src/supra/supradoc/client/researchReports.ts"],
  ["src/client/runExport.ts", "src/supra/supradoc/client/runExport.ts"],
  // Storage / index / config residency (#7800 storage slice).
  ["src/config/reportBodyStore.ts", "src/supra/supradoc/config/reportBodyStore.ts"],
  ["src/config/reportGeneratorModes.ts", "src/supra/supradoc/config/reportGeneratorModes.ts"],
  ["src/services/reportBodyStore.ts", "src/supra/supradoc/adapters/reportBodyStore.ts"],
  ["src/services/reportBlobStore.ts", "src/supra/supradoc/adapters/reportBlobStore.ts"],
  ["src/services/reportAiSearchIndex.ts", "src/supra/supradoc/adapters/reportAiSearchIndex.ts"],
  ["src/services/reportSemanticIndex.ts", "src/supra/supradoc/adapters/reportSemanticIndex.ts"],
  ["src/services/parentScreenReportStore.ts", "src/supra/supradoc/adapters/parentScreenReportStore.ts"],
  ["src/services/canonicalReportLeg.ts", "src/supra/supradoc/core/canonicalReportLeg.ts"],
  ["src/services/reportTimestamp.ts", "src/supra/supradoc/core/reportTimestamp.ts"],
  ["src/services/stockReportFormatStatus.ts", "src/supra/supradoc/core/stockReportFormatStatus.ts"],
  ["src/data/canonicalReportPorts.ts", "src/supra/supradoc/ports/canonicalReportPorts.ts"],
  ["src/data/canonicalReportStorePorts.ts", "src/supra/supradoc/ports/canonicalReportStorePorts.ts"],
  ["src/data/createCanonicalReportStorePorts.ts", "src/supra/supradoc/adapters/createCanonicalReportStorePorts.ts"],
  ["src/data/doSqliteCanonicalReportStoreAdapter.ts", "src/supra/supradoc/adapters/doSqliteCanonicalReportStoreAdapter.ts"],
  ["src/data/inMemoryCanonicalReportStoreAdapters.ts", "src/supra/supradoc/adapters/inMemoryCanonicalReportStoreAdapters.ts"],
  // Residency completion (#7800): doors, A2A, canonical adapter.
  ["src/api/v2/routes/supradocRoutes.ts", "src/supra/supradoc/doors/v2Routes.ts"],
  ["src/a2a/reportAssetDispatch.ts", "src/supra/supradoc/doors/a2aDispatch.ts"],
  ["src/supra/suprakno/adapters/d1CanonicalReportStoreAdapter.ts", "src/supra/supradoc/adapters/d1CanonicalReportStoreAdapter.ts"],
];

function archivePath(old: string): string {
  return `archive/${old.replace(/\.ts$/, ".deprecated.ts")}`;
}

describe("supradoc singularity census (#7800)", () => {
  const files = walk("src").filter((f) => /\.tsx?$/.test(f));
  const contents = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));

  it("document libraries imported only inside supradoc", () => {
    const offenders = files.filter(
      (f) =>
        !f.startsWith("src/supra/supradoc/") &&
        /from\s+["'](pdf-lib|@e965\/xlsx)["']|import\(["'](pdf-lib|@e965\/xlsx)["']\)/.test(
          contents.get(f)!,
        ),
    );
    expect(offenders).toEqual([]);
  });

  it("every moved module is gone live, archived with successor marker, successor present", () => {
    for (const [old, successor] of MOVED) {
      expect(files, old).not.toContain(old);
      // #7530: the DO canonical-report adapter successor was itself
      // deleted in the DO exit; its D1 successor is the live home.
      const liveSuccessor =
        successor ===
        "src/supra/supradoc/adapters/doSqliteCanonicalReportStoreAdapter.ts"
          ? "src/supra/supradoc/adapters/d1CanonicalReportStoreAdapter.ts"
          : successor;
      expect(existsSync(liveSuccessor), liveSuccessor).toBe(true);
      const arch = archivePath(old);
      expect(existsSync(arch), arch).toBe(true);
      const firstLine = readFileSync(arch, "utf8").split("\n", 1)[0];
      expect(firstLine, arch).toContain("@deprecated");
      expect(firstLine, arch).toContain(successor);
    }
  });

  it("no live reference imports a moved module by its old path", () => {
    const basenames = MOVED.map(([old]) =>
      old.replace(/^.*\//, "").replace(/\.ts$/, ""),
    );
    const specRe = new RegExp(
      `(?:from\\s+|import\\(\\s*|export[^"']*from\\s+)["'](\\.{1,2}/[^"']*?/(${basenames.join("|")}))["']`,
    );
    const refs = files.filter(
      (f) => !f.startsWith("src/supra/supradoc/") && specRe.test(contents.get(f)!),
    );
    expect(refs).toEqual([]);
  });

  it("storage symbols are defined only inside supradoc", () => {
    const defRe =
      /export\s+(?:async\s+)?(?:function|class|const)\s+(putReportPdf|getReportPdf|createFormatAssetStore|r2KeyForStorageKey|r2OnlyBlobMetaStorage|createReportBodyStore|indexCanonicalReport|indexCanonicalReportInAiSearch|storeParentScreenReportCanonical|createCanonicalReportStorePorts|DoSqliteCanonicalReportStore)\b/;
    const offenders = files.filter(
      (f) => !f.startsWith("src/supra/supradoc/") && defRe.test(contents.get(f)!),
    );
    expect(offenders).toEqual([]);
  });
});
