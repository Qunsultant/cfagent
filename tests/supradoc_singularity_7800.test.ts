import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// #7800 singularity: SupraDoc is the ONLY document-generation home.
// No pdf-lib/@e965/xlsx import and no old parallel module path
// outside src/supra/supradoc.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
describe("supradoc singularity census (#7800)", () => {
  const files = walk("src").filter((f) => /\.tsx?$/.test(f));
  it("document libraries imported only inside supradoc", () => {
    const offenders = files.filter(
      (f) =>
        !f.startsWith("src/supra/supradoc/") &&
        /from\s+["'](pdf-lib|@e965\/xlsx)["']|import\(["'](pdf-lib|@e965\/xlsx)["']\)/.test(
          readFileSync(f, "utf8"),
        ),
    );
    expect(offenders).toEqual([]);
  });
  it("old parallel generation modules are gone", () => {
    for (const gone of [
      "src/services/unifiedReportPipeline.ts",
      "src/services/stockReportArtifacts.ts",
      "src/services/generateJobs.ts",
      "src/services/goalScreenReports.ts",
    ]) {
      expect(files).not.toContain(gone);
    }
    const refs = files.filter((f) =>
      /from\s+["'][^"']*(unifiedReportPipeline|stockReportArtifacts|services\/generateJobs|services\/goalScreenReports)["']/.test(
        readFileSync(f, "utf8"),
      ),
    );
    expect(refs).toEqual([]);
  });
});
