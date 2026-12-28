// Generation: generated archive-resolution contract retiring equivalent manual test tests/shell_conformance.test.ts deleted same PR, assertions carried; census classification derived, no new manual pin/census
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

describe("archive resolution classification (#8971)", () => {
  it("archive census classifies every successor-less entry into one resolution class (#8287)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-archive-census-"));
    const write = (rel: string, content: string) => {
      const target = path.join(dir, rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    };
    try {
      write("src/live.ts", "export const live = 1;\n");
      write("src/mirrored.ts", "export const mirrored = 1;\n");
      write("src/supra/thing/moved.ts", "export const moved = 1;\n");
      write("docs/a/index.md", "# A\n");
      write("docs/b/index.md", "# B\n");
      write("archive/src/proven.deprecated.ts", "// superseded-by: src/live.ts\nexport const p = 1;\n");
      write("archive/src/mirrored.deprecated.ts", "export const mirrored = 0;\n");
      write("archive/src/old/moved.deprecated.ts", "export const moved = 0;\n");
      write("archive/docs/index.deprecated.md", "# Index\n");
      write("archive/src/lost.deprecated.ts", "export const lost = 1;\n");
      write("archive/docs/lost.deprecated.md", "# Lost\n");
      write("archive/config/lost.deprecated.json", "{}\n");
      write("archive/src/stale.deprecated.ts", "// superseded-by: src/gone.ts\nexport const s = 1;\n");
      write("archive/archive/src/dup.deprecated.ts", "export const dup = 1;\n");
      // @ts-expect-error script module has no types
      const { census } = await import("../../../../scripts/ci/archive-census.mjs");
      const result = census(dir);
      expect(result.successorLess).toBe(8);
      expect(result.resolution.total).toBe(8);
      expect(result.resolution.byClass).toEqual({
        "ambiguous-candidate": 1,
        "config-disposition": 1,
        "delete-duplicate": 1,
        "document-disposition": 1,
        "fix-marker": 1,
        "mark-successor": 1,
        "restore-or-retire": 1,
        "verify-candidate": 1,
      });
      const byPath = Object.fromEntries(
        result.detail.resolution.map((r: any) => [r.path, r]),
      );
      expect(byPath["archive/src/proven.deprecated.ts"]).toBeUndefined();
      expect(byPath["archive/src/mirrored.deprecated.ts"].candidate).toBe("src/mirrored.ts");
      expect(byPath["archive/src/old/moved.deprecated.ts"].candidate).toBe(
        "src/supra/thing/moved.ts",
      );
      expect(byPath["archive/src/lost.deprecated.ts"].owner).toBe("src");
      const classSum = Object.values(result.resolution.byClass).reduce(
        (n: number, v: any) => n + v,
        0,
      );
      expect(classSum).toBe(result.resolution.total);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe("shell conformance list", () => {
  it("lists only known route ids, without duplicates", async () => {
    const root = path.resolve(__dirname, "../../../..");
    const { getRoute } = await import("../../../../src/client/routes");
    const list = JSON.parse(
      fs.readFileSync(path.join(root, "tests/shell_conformance_1804.json"), "utf8"),
    ) as { migrated: string[] };
    expect(Array.isArray(list.migrated)).toBe(true);
    expect(new Set(list.migrated).size).toBe(list.migrated.length);
    for (const id of list.migrated) {
      expect(getRoute(id)).toBeDefined();
    }
  });
  });
});
